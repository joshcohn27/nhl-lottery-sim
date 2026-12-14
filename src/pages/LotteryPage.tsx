import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  DRAFT_YEAR,
  LOTTERY_COMBOS_BY_SLOT,
  LOTTERY_EFFECTIVE_PICK1_ODDS_BY_SLOT,
  LOTTERY_ODDS_BY_SLOT,
  LOTTERY_TEAM_COUNT,
  MAX_MOVE_UP,
  SEASON_LABEL,
} from "../lib/config";
import { getLotteryPool, isSeasonComplete, type TeamStanding } from "../lib/standings";
import { resolvePlayoffPickOrder, type PlayoffResults } from "../lib/playoffDraftOrder";
import {
  MULTI_RECIPIENT_SEPARATOR,
  applyRound1Overlay,
  applyRound2Overlay,
  type Round1Rule,
  type Round2Rule,
} from "../lib/pickTrades";
import {
  isEligibleToAdvance,
  teamsWithAdvanceHistory,
  type LotteryHistory,
} from "../lib/lotteryEligibility";
import {
  applyLotteryDrawAssignment,
  didLotteryMoveImprovePick,
  getAwardedPick,
  getHighestAllowedPick,
  getNextOpenLotteryPick,
  getOccupiedPicks,
  parseComboCsv,
  resolveCombo,
  getAliveSlots,
  getPossibleFourthBallsBySlot,
  buildLotteryPickByTeam,
  buildLotterySlots,
  type LotteryAssignment,
  type LotteryComboRow,
} from "../lib/lotteryDraw";
import { TradedPickTeam } from "../components/TradedPickTeam";
import { DraftRoom } from "../components/DraftRoom";
import { DraftSettings, type SettingsTeam } from "../components/DraftSettings";
import { chooseAutoPick } from "../lib/autoPick";
import { Tooltip } from "../components/Tooltip";
import { abbrevForTeamName } from "../lib/teams";
import {
  formatProspectMeta,
  parseProspectsCsv,
  prospectMatchesPositionFilter,
  type Prospect,
  type ProspectPositionFilter,
} from "../lib/prospects";
import "./LotteryPage.css";

interface StandingsFile {
  updated: string | null;
  seasonId: number;
  provisional: boolean;
  provisionalNote?: string;
  teams: TeamStanding[];
}

interface PickTradesFile {
  round1: Round1Rule[];
  round2: Round2Rule[];
}

interface DraftPick {
  team: string;
  pick: number;
  note: string;
  player: Prospect | null;
}

interface Round2Pick {
  pick: number;
  team: string;
  note: string;
  forfeited: boolean;
  player: Prospect | null;
}

const COMBOS_CSV_PATH = "/mock/combos.csv";
const PROSPECTS_CSV_PATH = "/mock/prospects.csv";
const STANDINGS_JSON_PATH = "/data/standings.json";
const PICK_TRADES_JSON_PATH = "/data/pick-trades.json";
const LOTTERY_HISTORY_JSON_PATH = "/data/lottery-history.json";
const PLAYOFF_RESULTS_JSON_PATH = "/data/playoff-results.json";
const GAMES_IN_SEASON = 84;


function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// Styled after the NHL's real lottery balls: white ping pong balls with a
// bold black number, underlined so a 6 can't be mistaken for a 9.
function DrawnBall({ n, isNew }: { n: number; isNew: boolean }) {
  return (
    <div className="lotto-ball" style={{ animation: isNew ? "ballDrop .4s cubic-bezier(.22,.61,.36,1)" : "none" }}>
      <span className="lotto-ball-number">{n}</span>
    </div>
  );
}

function BallSlot({ idx }: { idx: number }) {
  return (
    <div
      style={{
        width: 64,
        height: 64,
        borderRadius: "50%",
        border: "2px dashed #b9b9c2",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#9a9aa5",
        fontSize: 13,
        fontWeight: 700,
        flexShrink: 0,
      }}
    >
      {idx + 1}
    </div>
  );
}

const SAVE_VIEW_CLOSE_MESSAGE = "close-draft-save-view";
/** Pause before a computer-controlled team makes its pick. */
const CPU_PICK_DELAY_MS = 700;

export default function LotteryPage() {
  const { pathname } = useLocation();
  const pickLockRef = useRef(false);

  // useEffect(() => {
  //   document.title = "NHL Mock Draft Simulator";
  // }, []);

  const [comboRows, setComboRows] = useState<LotteryComboRow[]>([]);
  const [csvStatus, setCsvStatus] = useState("Loading NHL combination table...");
  const [prospects, setProspects] = useState<Prospect[]>([]);
  const [prospectStatus, setProspectStatus] = useState("Loading prospects...");
  const [standingsFile, setStandingsFile] = useState<StandingsFile | null>(null);
  const [standingsStatus, setStandingsStatus] = useState("Loading standings...");
  const [pickTrades, setPickTrades] = useState<PickTradesFile | null>(null);
  const [lotteryHistory, setLotteryHistory] = useState<LotteryHistory | null>(null);
  const [playoffResults, setPlayoffResults] = useState<PlayoffResults | null>(null);

  const [drawnBalls, setDrawnBalls] = useState<number[]>([]);
  const [currentDraw, setCurrentDraw] = useState(1);
  const [pick1Winner, setPick1Winner] = useState<string | null>(null);
  const [pick2Winner, setPick2Winner] = useState<string | null>(null);
  const [pick1AwardedSlot, setPick1AwardedSlot] = useState<number | null>(null);
  const [pick2AwardedSlot, setPick2AwardedSlot] = useState<number | null>(null);
  const [lotteryAssignments, setLotteryAssignments] = useState<LotteryAssignment[]>([]);
  const [resultLabel, setResultLabel] = useState("Ready to draw");
  const [resultTeam, setResultTeam] = useState("");
  const [lottoPhase, setLottoPhase] = useState<"lottery" | "draft">("lottery");
  const [lottoDone, setLottoDone] = useState(false);
  const [newBallIdx, setNewBallIdx] = useState<number | null>(null);

  const [draftPicks, setDraftPicks] = useState<DraftPick[]>([]);
  const [currentPickIdx, setCurrentPickIdx] = useState(0);
  const [takenProspects, setTakenProspects] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState("");
  const [positionFilter, setPositionFilter] = useState<ProspectPositionFilter>("all");
  const [copyLabel, setCopyLabel] = useState("Copy Results");
  const [lookupOpen, setLookupOpen] = useState(false);
  const [saveViewHtml, setSaveViewHtml] = useState<string | null>(null);
  const saveViewFrameRef = useRef<HTMLIFrameElement>(null);
  const [lookupSearch, setLookupSearch] = useState("");

  const [round2Assignments, setRound2Assignments] = useState<Record<number, Prospect>>({});
  const [round2PickIdx, setRound2PickIdx] = useState(0);
  const [mockRounds, setMockRounds] = useState<1 | 2>(1);
  const [roundsSelected, setRoundsSelected] = useState(false);
  const [currentRound, setCurrentRound] = useState<1 | 2>(1);
  // null = the user controls every team (the default).
  const [controlledTeams, setControlledTeams] = useState<string[] | null>(null);
  const [timerEnabled, setTimerEnabled] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(60);
  const [clock, setClock] = useState<{ key: string; secondsLeft: number } | null>(null);
  // False from the settings screen until the user starts the draft room's clock.
  const [draftStarted, setDraftStarted] = useState(false);

  useEffect(() => {
    fetch(COMBOS_CSV_PATH)
      .then((res) => {
        if (!res.ok) throw new Error("CSV not found");
        return res.text();
      })
      .then((text) => {
        const parsed = parseComboCsv(text);
        setComboRows(parsed);
        setCsvStatus(`Loaded ${parsed.length} NHL lottery combinations.`);
      })
      .catch(() => {
        setCsvStatus("Could not load combos.csv. Make sure combos.csv is in /public.");
      });
  }, []);

  useEffect(() => {
    fetch(PROSPECTS_CSV_PATH)
      .then((res) => {
        if (!res.ok) throw new Error("Prospect CSV not found");
        return res.text();
      })
      .then((text) => {
        const parsed = parseProspectsCsv(text);
        setProspects(parsed);
        setProspectStatus(`Loaded ${parsed.length} prospects.`);
      })
      .catch(() => {
        setProspectStatus("Could not load prospects.csv. Make sure prospects.csv is in /public.");
      });
  }, []);

  useEffect(() => {
    fetch(STANDINGS_JSON_PATH)
      .then((res) => {
        if (!res.ok) throw new Error("standings.json not found");
        return res.json();
      })
      .then((data: StandingsFile) => {
        setStandingsFile(data);
        setStandingsStatus(
          data.provisional
            ? `Provisional order (${data.teams.length} teams) - seeded from last season, not yet live.`
            : `Standings last updated ${new Date(data.updated ?? "").toLocaleString()}.`
        );
      })
      .catch(() => {
        setStandingsStatus("Could not load standings.json. Make sure it exists at /public/data/standings.json.");
      });
  }, []);

  useEffect(() => {
    fetch(PICK_TRADES_JSON_PATH)
      .then((res) => {
        if (!res.ok) throw new Error("pick-trades.json not found");
        return res.json();
      })
      .then((data: PickTradesFile) => setPickTrades(data))
      .catch(() => console.warn("Could not load pick-trades.json"));
  }, []);

  useEffect(() => {
    fetch(LOTTERY_HISTORY_JSON_PATH)
      .then((res) => {
        if (!res.ok) throw new Error("lottery-history.json not found");
        return res.json();
      })
      .then((data: LotteryHistory) => setLotteryHistory(data))
      .catch(() => console.warn("Could not load lottery-history.json"));
  }, []);

  useEffect(() => {
    fetch(PLAYOFF_RESULTS_JSON_PATH)
      .then((res) => {
        if (!res.ok) throw new Error("playoff-results.json not found");
        return res.json();
      })
      .then((data: { results: PlayoffResults | null }) => setPlayoffResults(data.results))
      .catch(() => console.warn("Could not load playoff-results.json"));
  }, []);

  useEffect(() => {
    if (!lookupOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setLookupOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [lookupOpen]);

  const seasonComplete = useMemo(
    () => (standingsFile ? isSeasonComplete(standingsFile.teams, GAMES_IN_SEASON) : false),
    [standingsFile]
  );

  const lotteryPool = useMemo(() => {
    if (!standingsFile) return { lotteryTeams: [], otherTeams: [] };
    return getLotteryPool(standingsFile.teams);
  }, [standingsFile]);

  const lotteryTeams = useMemo(
    () =>
      lotteryPool.lotteryTeams.map((team, idx) => ({
        ...team,
        pick: idx + 1,
        odds: LOTTERY_ODDS_BY_SLOT[idx] ?? 0,
        combos: LOTTERY_COMBOS_BY_SLOT[idx] ?? 0,
        effectivePick1Odds: LOTTERY_EFFECTIVE_PICK1_ODDS_BY_SLOT[idx] ?? 0,
      })),
    [lotteryPool.lotteryTeams]
  );

  // Picks 17-32: by regular-season record until this year's playoff results
  // are known, then re-ordered by how far each team advanced (conference
  // final losers picks 29-30, Cup Final loser/champion picks 31-32).
  const playoffPickOrder = useMemo(
    () => resolvePlayoffPickOrder(lotteryPool.otherTeams, playoffResults),
    [lotteryPool.otherTeams, playoffResults]
  );

  const nonLotteryTeams = useMemo(
    () =>
      playoffPickOrder.map((team, idx) => ({
        ...team,
        pick: LOTTERY_TEAM_COUNT + idx + 1,
      })),
    [playoffPickOrder]
  );

  const round1ConditionTooltips = useMemo(() => {
    const tooltips = new Map<string, string>();

    for (const rule of pickTrades?.round1 ?? []) {
      if (rule.type === "unconditional") {
        tooltips.set(rule.from, `This pick has been traded to ${rule.to}.`);
      } else if (rule.type === "multiRecipient") {
        tooltips.set(rule.from, `This pick has been traded, split between ${rule.to.join(" or ")}.`);
      } else if (rule.type === "protectedTopN") {
        tooltips.set(
          rule.team,
          `Protected top-${rule.topN}: if this pick lands outside the top ${rule.topN}, it goes to ${rule.transferTo}.`
        );
      } else {
        tooltips.set(
          rule.team,
          `If outside the top ${rule.topN}, this pick goes to ${rule.outsideTopNRecipient}. If inside the top ${rule.topN}: ${rule.insideTopNLabel}.`
        );
      }
    }

    return tooltips;
  }, [pickTrades]);

  const advanceHistory = useMemo(
    () => (lotteryHistory ? teamsWithAdvanceHistory(DRAFT_YEAR, lotteryHistory) : []),
    [lotteryHistory]
  );

  const teamsAtWinLimit = advanceHistory
    .filter((h) => lotteryHistory !== null && h.wins >= lotteryHistory.rule.maxWins)
    .map((h) => h.team);

  const sortedDrawn = useMemo(() => [...drawnBalls].sort((a, b) => a - b), [drawnBalls]);

  const aliveTeams = useMemo(() => {
    if (drawnBalls.length === 0 || drawnBalls.length >= 4 || lottoDone) {
      return new Set(lotteryTeams.map((t) => t.name));
    }

    const aliveSlots = getAliveSlots(comboRows, sortedDrawn);
    return new Set(
      [...aliveSlots]
        .map((slot) => lotteryTeams[slot - 1]?.name)
        .filter((name): name is string => Boolean(name))
    );
  }, [comboRows, drawnBalls.length, lottoDone, lotteryTeams, sortedDrawn]);

  const possibleFourthBallsByTeam = useMemo(() => {
    if (drawnBalls.length !== 3 || lottoDone) return {};

    const bySlot = getPossibleFourthBallsBySlot(comboRows, sortedDrawn);
    const byTeam: Record<string, number[]> = {};

    Object.entries(bySlot).forEach(([slotStr, balls]) => {
      const name = lotteryTeams[Number(slotStr) - 1]?.name;
      if (name) byTeam[name] = balls;
    });

    return byTeam;
  }, [comboRows, drawnBalls.length, lottoDone, lotteryTeams, sortedDrawn]);

  const comboDisplay = [0, 1, 2, 3]
    .map((i) => (sortedDrawn[i] !== undefined ? String(sortedDrawn[i]).padStart(2, "0") : "__"))
    .join(" – ");

  const isDraftDone = draftPicks.length > 0 && draftPicks.every((pick) => pick.player);
  const draftActionDisabled = isDraftDone || prospects.length === 0;
  const curPick = draftPicks[currentPickIdx];

  const safelyAssignPicks = useCallback(
    (mode: "manual" | "auto-next" | "auto-all", manualProspect?: Prospect | null) => {
      if (pickLockRef.current || draftActionDisabled) return;

      pickLockRef.current = true;

      const getSmartAutoPick = (
        picks: DraftPick[],
        takenRanks: Set<number>,
        teamName: string,
        pickNumber: number
      ): Prospect | undefined => {
        const teamPositions = picks
          .filter((p) => p.team === teamName && p.player)
          .map((p) => p.player!.pos);

        const available = prospects.filter((p) => !takenRanks.has(p.rank));
        return chooseAutoPick(available, teamPositions, pickNumber);
      };

      setDraftPicks((prev) => {
        const updated = [...prev];
        const latestTaken = new Set<number>();

        updated.forEach((pick) => {
          if (pick.player) latestTaken.add(pick.player.rank);
        });

        const nextOpenPickIdx = updated.findIndex((pick) => !pick.player);

        if (nextOpenPickIdx === -1) {
          setCurrentPickIdx(updated.length);
          setTakenProspects(latestTaken);
          pickLockRef.current = false;
          return updated;
        }

        if (mode === "manual") {
          if (!manualProspect || latestTaken.has(manualProspect.rank)) {
            pickLockRef.current = false;
            return updated;
          }
          updated[nextOpenPickIdx] = { ...updated[nextOpenPickIdx], player: manualProspect };
          latestTaken.add(manualProspect.rank);
        }

        if (mode === "auto-next") {
          const teamName = updated[nextOpenPickIdx].team;
          const pick = getSmartAutoPick(updated, latestTaken, teamName, updated[nextOpenPickIdx].pick);
          if (!pick) { pickLockRef.current = false; return updated; }
          updated[nextOpenPickIdx] = { ...updated[nextOpenPickIdx], player: pick };
          latestTaken.add(pick.rank);
        }

        if (mode === "auto-all") {
          let idx = nextOpenPickIdx;
          while (idx < updated.length) {
            if (updated[idx].player) { idx++; continue; }
            const teamName = updated[idx].team;
            const pick = getSmartAutoPick(updated, latestTaken, teamName, updated[idx].pick);
            if (!pick) break;
            updated[idx] = { ...updated[idx], player: pick };
            latestTaken.add(pick.rank);
            idx++;
          }
        }

        const nextIdx = updated.findIndex((pick) => !pick.player);
        setCurrentPickIdx(nextIdx === -1 ? updated.length : nextIdx);
        setTakenProspects(latestTaken);
        pickLockRef.current = false;
        return updated;
      });
    },
    [draftActionDisabled, prospects]
  );

  const round2Base = useMemo((): Round2Pick[] => {
    if (!standingsFile || !pickTrades) return [];

    // Same team order as round 1 (lottery teams by standings, playoff teams
    // by advancement once known), offset by a full round of picks.
    const base = [
      ...lotteryTeams.map((team, idx) => ({
        pick: LOTTERY_TEAM_COUNT * 2 + idx + 1,
        team: team.name,
        note: "",
        forfeited: false,
        player: null as Prospect | null,
      })),
      ...playoffPickOrder.map((team, idx) => ({
        pick: LOTTERY_TEAM_COUNT * 3 + idx + 1,
        team: team.name,
        note: "",
        forfeited: false,
        player: null as Prospect | null,
      })),
    ];

    return applyRound2Overlay(base, pickTrades.round2);
  }, [standingsFile, pickTrades, lotteryTeams, playoffPickOrder]);

  const round2Picks = useMemo(
    () => round2Base.map((p) => ({ ...p, player: round2Assignments[p.pick] ?? null })),
    [round2Base, round2Assignments]
  );

  const safelyAssignRound2Picks = useCallback(
    (mode: "manual" | "auto-next" | "auto-all", manualProspect?: Prospect | null) => {
      if (pickLockRef.current) return;

      pickLockRef.current = true;

      const getSmartAutoPick = (
        r1picks: DraftPick[],
        r2picks: Round2Pick[],
        takenRanks: Set<number>,
        teamName: string,
        pickNumber: number
      ): Prospect | undefined => {
        const teamPositions = [
          ...r1picks.filter((p) => p.team === teamName && p.player).map((p) => p.player!.pos),
          ...r2picks.filter((p) => p.team === teamName && p.player).map((p) => p.player!.pos),
        ];

        const available = prospects.filter((p) => !takenRanks.has(p.rank));
        return chooseAutoPick(available, teamPositions, pickNumber);
      };

      const updated = [...round2Picks];
      const latestTaken = new Set<number>();

      draftPicks.forEach((p) => { if (p.player) latestTaken.add(p.player.rank); });
      updated.forEach((p) => { if (p.player) latestTaken.add(p.player.rank); });

      const commitAssignments = () => {
        const assignments: Record<number, Prospect> = {};
        updated.forEach((p) => {
          if (p.player) assignments[p.pick] = p.player;
        });
        setRound2Assignments(assignments);
      };

      const nextOpenIdx = updated.findIndex((p) => !p.player && !p.forfeited);

      if (nextOpenIdx === -1) {
        setRound2PickIdx(updated.length);
        setTakenProspects(latestTaken);
        pickLockRef.current = false;
        return;
      }

      if (mode === "manual") {
        if (!manualProspect || latestTaken.has(manualProspect.rank)) {
          pickLockRef.current = false;
          return;
        }
        updated[nextOpenIdx] = { ...updated[nextOpenIdx], player: manualProspect };
        latestTaken.add(manualProspect.rank);
      }

      if (mode === "auto-next") {
        const teamName = updated[nextOpenIdx].team;
        const pick = getSmartAutoPick(draftPicks, updated, latestTaken, teamName, updated[nextOpenIdx].pick);
        if (!pick) { pickLockRef.current = false; return; }
        updated[nextOpenIdx] = { ...updated[nextOpenIdx], player: pick };
        latestTaken.add(pick.rank);
      }

      if (mode === "auto-all") {
        let idx = nextOpenIdx;
        while (idx < updated.length) {
          if (updated[idx].player || updated[idx].forfeited) { idx++; continue; }
          const teamName = updated[idx].team;
          const pick = getSmartAutoPick(draftPicks, updated, latestTaken, teamName, updated[idx].pick);
          if (!pick) break;
          updated[idx] = { ...updated[idx], player: pick };
          latestTaken.add(pick.rank);
          idx++;
        }
      }

      const nextIdx = updated.findIndex((p) => !p.player && !p.forfeited);
      setRound2PickIdx(nextIdx === -1 ? updated.length : nextIdx);
      setTakenProspects(latestTaken);
      commitAssignments();
      pickLockRef.current = false;
    },
    [draftPicks, prospects, round2Picks]
  );

  // Moving between the lottery, the draft settings and each round of the draft
  // starts back at the top of the page (the Start Mock Draft button sits below
  // the standings table).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [lottoPhase, roundsSelected, currentRound]);

  // Whose pick it is right now, and whether the user is the one making it.
  const activeRound = lottoPhase === "draft" && roundsSelected ? currentRound : null;
  const round2Done = round2Picks.every((p) => p.player || p.forfeited);
  const onClockTeam =
    activeRound === 1
      ? isDraftDone
        ? undefined
        : curPick?.team
      : activeRound === 2 && !round2Done
        ? round2Picks[round2PickIdx]?.team
        : undefined;
  const onClockKey = onClockTeam ? `${activeRound}-${activeRound === 1 ? currentPickIdx : round2PickIdx}` : null;
  const userOnClock = !!onClockTeam && (controlledTeams === null || controlledTeams.includes(onClockTeam));

  const autoPickOnClockRef = useRef<() => void>(() => {});
  useEffect(() => {
    autoPickOnClockRef.current = () => {
      if (activeRound === 1) safelyAssignPicks("auto-next");
      else if (activeRound === 2) safelyAssignRound2Picks("auto-next");
    };
  });

  // When a computer team has the first pick, the draft room opens paused so
  // the user can look over the board and set favorites first. Once any pick
  // is made the draft is under way.
  const awaitingStart =
    activeRound === 1 && !draftStarted && !userOnClock && !!onClockTeam && draftPicks.every((p) => !p.player);

  // Teams the user isn't controlling pick on their own, after a short pause
  // so each pick is visible as it happens.
  useEffect(() => {
    if (!onClockKey || userOnClock || awaitingStart) return;
    const timeout = setTimeout(() => autoPickOnClockRef.current(), CPU_PICK_DELAY_MS);
    return () => clearTimeout(timeout);
  }, [onClockKey, userOnClock, awaitingStart]);

  // Pick timer: restarts for each of the user's picks; at zero the pick is
  // made automatically.
  const clockSecondsLeft =
    timerEnabled && userOnClock && onClockKey
      ? clock?.key === onClockKey
        ? clock.secondsLeft
        : timerSeconds
      : null;

  useEffect(() => {
    if (clockSecondsLeft === null || !onClockKey) return;
    if (clockSecondsLeft <= 0) {
      autoPickOnClockRef.current();
      return;
    }
    const timeout = setTimeout(() => setClock({ key: onClockKey, secondsLeft: clockSecondsLeft - 1 }), 1000);
    return () => clearTimeout(timeout);
  }, [clockSecondsLeft, onClockKey]);

  const settingsTeams = useMemo((): SettingsTeam[] => {
    const owned = [...draftPicks, ...(mockRounds === 2 ? round2Picks.filter((p) => !p.forfeited) : [])];
    return [...lotteryTeams, ...nonLotteryTeams].map((team) => {
      const picks = owned.filter((p) => p.team === team.name).map((p) => p.pick);
      return {
        name: team.name,
        divisionAbbrev: team.divisionAbbrev,
        firstPick: picks.length > 0 ? Math.min(...picks) : null,
        pickCount: picks.length,
      };
    });
  }, [draftPicks, lotteryTeams, mockRounds, nonLotteryTeams, round2Picks]);

  const currentTargetPick = useMemo(
    () => getNextOpenLotteryPick(lotteryAssignments, lotteryTeams.length),
    [lotteryAssignments, lotteryTeams.length]
  );

  const buildOrderFromLotteryAssignments = useCallback(
    (assignments: LotteryAssignment[]) => {
      const lotteryTeamNames = lotteryTeams.map((t) => t.name);
      const slots = buildLotterySlots(assignments, lotteryTeamNames);

      const round1Base: DraftPick[] = [
        ...lotteryTeams.map((team) => ({
          team: slots[team.pick] ?? team.name,
          pick: team.pick,
          note: "",
          player: null,
        })),
        ...nonLotteryTeams.map((team) => ({ team: team.name, pick: team.pick, note: "", player: null })),
      ];

      const withOverlay = pickTrades ? applyRound1Overlay(round1Base, pickTrades.round1) : round1Base;

      return [...withOverlay].sort((a, b) => a.pick - b.pick);
    },
    [lotteryTeams, nonLotteryTeams, pickTrades]
  );

  // Each team's own pick as the lottery currently stands (its standings slot
  // until a drawing moves it), keyed by the team the standings row belongs
  // to. Rows must be looked up by team, never by row position: after a
  // drawing, pick N is usually held by a different team than the one that
  // finished Nth, and that row's record and odds belong to the latter.
  const currentPickByTeam = useMemo(() => {
    const pickByTeam = buildLotteryPickByTeam(
      lotteryAssignments,
      lotteryTeams.map((t) => t.name)
    );
    nonLotteryTeams.forEach((team) => pickByTeam.set(team.name, team.pick));
    return pickByTeam;
  }, [lotteryAssignments, lotteryTeams, nonLotteryTeams]);

  // The same trade-arrow treatment as the Full Order page, per team.
  const round1PickByOriginalTeam = useMemo(() => {
    const base = [...lotteryTeams, ...nonLotteryTeams].map((team) => ({
      team: team.name,
      pick: currentPickByTeam.get(team.name) ?? team.pick,
      note: "",
    }));
    const withOverlay = pickTrades ? applyRound1Overlay(base, pickTrades.round1) : base;

    return new Map(base.map((pick, idx) => [pick.team, withOverlay[idx]]));
  }, [currentPickByTeam, lotteryTeams, nonLotteryTeams, pickTrades]);

  // Standings order while the lottery is in progress; final draft order once
  // both drawings are done.
  const displayedLotteryTeams = useMemo(() => {
    if (!lottoDone) return lotteryTeams;
    return [...lotteryTeams].sort(
      (a, b) => (currentPickByTeam.get(a.name) ?? a.pick) - (currentPickByTeam.get(b.name) ?? b.pick)
    );
  }, [currentPickByTeam, lotteryTeams, lottoDone]);

  const finalizeLottery = useCallback(
    (assignments: LotteryAssignment[]) => {
      const order = buildOrderFromLotteryAssignments(assignments);

      pickLockRef.current = false;
      setDraftPicks(order);
      setCurrentPickIdx(0);
      setTakenProspects(new Set());
      setLottoDone(true);
    },
    [buildOrderFromLotteryAssignments]
  );

  const evaluateCombo = useCallback(
    (balls: number[], draw: number, p1w: string | null, assignmentsBeforeDraw: LotteryAssignment[]) => {
      const resolved = resolveCombo(comboRows, balls);

      if (!resolved || resolved === "redraw") {
        setResultLabel("REDRAW - Invalid combo [11-12-13-14]");
        setResultTeam("");

        setTimeout(() => {
          setDrawnBalls([]);
          setNewBallIdx(null);
          setResultLabel(draw === 1 ? "Draw 1 ready" : `Draw ${draw} ready`);
        }, 1800);

        return;
      }

      const winner = lotteryTeams[resolved.slot - 1]?.name;
      if (!winner) return;

      const alreadyAssigned = assignmentsBeforeDraw.some((assignment) => assignment.team === winner);

      if (alreadyAssigned || winner === p1w) {
        setResultLabel("REDRAW - Team already assigned a pick");
        setResultTeam(winner);

        setTimeout(() => {
          setDrawnBalls([]);
          setNewBallIdx(null);
          setResultLabel(`Draw ${draw} ready`);
          setResultTeam("");
        }, 1800);

        return;
      }

      const targetPick = getNextOpenLotteryPick(assignmentsBeforeDraw, lotteryTeams.length);
      const highestAllowedPick = getHighestAllowedPick(resolved.slot, MAX_MOVE_UP, lotteryTeams.length);
      const occupiedPicks = getOccupiedPicks(assignmentsBeforeDraw);
      const speculativeAwardedPick = getAwardedPick(targetPick, highestAllowedPick, occupiedPicks, lotteryTeams.length);
      const wouldImprove = didLotteryMoveImprovePick(resolved.slot, speculativeAwardedPick);

      if (wouldImprove && lotteryHistory && !isEligibleToAdvance(winner, DRAFT_YEAR, lotteryHistory)) {
        setResultLabel(`REDRAW - ${winner} ineligible (lottery win limit)`);
        setResultTeam(winner);

        setTimeout(() => {
          setDrawnBalls([]);
          setNewBallIdx(null);
          setResultLabel(`Draw ${draw} ready`);
          setResultTeam("");
        }, 1800);

        return;
      }

      const lotteryTeamNames = lotteryTeams.map((t) => t.name);
      const { assignments, awardedPick, defaultLockedTeam } = applyLotteryDrawAssignment(
        assignmentsBeforeDraw,
        winner,
        targetPick,
        highestAllowedPick,
        lotteryTeamNames
      );

      if (draw === 1) {
        setPick1Winner(winner);
        setPick1AwardedSlot(awardedPick);
        setLotteryAssignments(assignments);
        setResultLabel(awardedPick === targetPick ? `Pick ${targetPick} awarded to` : `Lottery win - moves up to Pick ${awardedPick}`);
        setResultTeam(
          defaultLockedTeam
            ? `${winner} · ${defaultLockedTeam} locks Pick ${targetPick}`
            : winner
        );

        setTimeout(() => {
          const nextPick = getNextOpenLotteryPick(assignments, lotteryTeams.length);
          setCurrentDraw(2);
          setDrawnBalls([]);
          setNewBallIdx(null);
          setResultLabel(`Draw 2 ready - Pick ${nextPick}`);
          setResultTeam("");
        }, 1400);

        return;
      }

      setPick2Winner(winner);
      setPick2AwardedSlot(awardedPick);
      setLotteryAssignments(assignments);
      setResultLabel(awardedPick === targetPick ? `Pick ${targetPick} awarded to` : `Lottery win - moves up to Pick ${awardedPick}`);
      setResultTeam(
        defaultLockedTeam
          ? `${winner} · ${defaultLockedTeam} locks Pick ${targetPick}`
          : winner
      );

      finalizeLottery(assignments);
    },
    [comboRows, finalizeLottery, lotteryHistory, lotteryTeams]
  );

  const drawOneBall = useCallback(() => {
    if (drawnBalls.length >= 4 || lottoDone || comboRows.length === 0 || lotteryTeams.length === 0) return;

    const remaining = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].filter(
      (b) => !drawnBalls.includes(b)
    );
    const pick = remaining[Math.floor(Math.random() * remaining.length)];
    const newBalls = [...drawnBalls, pick];

    setDrawnBalls(newBalls);
    setNewBallIdx(newBalls.length - 1);

    if (newBalls.length === 4) {
      evaluateCombo(newBalls, currentDraw, pick1Winner, lotteryAssignments);
    }
  }, [comboRows.length, currentDraw, drawnBalls, evaluateCombo, lottoDone, lotteryAssignments, lotteryTeams.length, pick1Winner]);

  const simDraw = useCallback(() => {
    if (lottoDone || comboRows.length === 0 || lotteryTeams.length === 0) return;

    const balls = [...drawnBalls];

    while (balls.length < 4) {
      const remaining = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].filter(
        (b) => !balls.includes(b)
      );
      balls.push(remaining[Math.floor(Math.random() * remaining.length)]);
    }

    setDrawnBalls(balls);
    setNewBallIdx(null);
    evaluateCombo(balls, currentDraw, pick1Winner, lotteryAssignments);
  }, [comboRows.length, currentDraw, drawnBalls, evaluateCombo, lottoDone, lotteryAssignments, lotteryTeams.length, pick1Winner]);

  const resetLottery = useCallback(() => {
    pickLockRef.current = false;
    setDrawnBalls([]);
    setCurrentDraw(1);
    setPick1Winner(null);
    setPick2Winner(null);
    setPick1AwardedSlot(null);
    setPick2AwardedSlot(null);
    setLotteryAssignments([]);
    setResultLabel("Ready to draw");
    setResultTeam("");
    setLottoDone(false);
    setLottoPhase("lottery");
    setDraftPicks([]);
    setCurrentPickIdx(0);
    setTakenProspects(new Set());
    setSearch("");
    setPositionFilter("all");
    setNewBallIdx(null);
    setCopyLabel("Copy Results");
    setRound2Assignments({});
    setRound2PickIdx(0);
    setCurrentRound(1);
    setRoundsSelected(false);
  }, []);

  const autoPick = useCallback(() => {
    safelyAssignPicks("auto-next");
  }, [safelyAssignPicks]);

  const autoPickAll = useCallback(() => {
    safelyAssignPicks("auto-all");
  }, [safelyAssignPicks]);

  const copyResults = useCallback(() => {
    // Only picks that have actually been made, and round 2 only when this
    // mock includes it - round2Picks always exists, even in a 1-round mock.
    const line = (p: { pick: number; team: string; note: string; player: Prospect }) =>
      `${p.pick}. ${p.team}${p.note ? " " + p.note : ""}: ${p.player.name} (${formatProspectMeta(p.player)})`;
    const made = <T extends { player: Prospect | null }>(picks: T[]) =>
      picks.filter((p): p is T & { player: Prospect } => p.player !== null);

    const r1lines = made(draftPicks).map(line).join("\n");
    const r2made = mockRounds === 2 ? made(round2Picks.filter((p) => !p.forfeited)) : [];
    const r2lines = r2made.length > 0 ? "\n\nRound 2\n\n" + r2made.map(line).join("\n") : "";

    navigator.clipboard.writeText(`${DRAFT_YEAR} NHL Mock Draft - Round 1\n\n${r1lines}${r2lines}`).then(() => {
      setCopyLabel("Copied!");
      setTimeout(() => setCopyLabel("Copy Results"), 2000);
    });
  }, [draftPicks, mockRounds, round2Picks]);

  const saveDraft = useCallback(() => {
    const origin = window.location.origin;
    const logoTag = (teamName: string) => {
      const abbrevs = teamName
        .replace(/\s*\(.*\)\s*$/, "")
        .split(MULTI_RECIPIENT_SEPARATOR)
        .map((name) => abbrevForTeamName(name));

      if (abbrevs.some((abbrev) => !abbrev)) return `<span class="logo-chip"></span>`;
      if (abbrevs.length === 1) return `<img class="logo" src="${origin}/logos/${abbrevs[0]}.svg" alt="" />`;

      // A pick split between two teams: both logos, stacked in the one cell.
      return `<span class="logo-pair">${abbrevs
        .map((abbrev) => `<img src="${origin}/logos/${abbrev}.svg" alt="" />`)
        .join("")}</span>`;
    };

    const renderRow = (pickNum: number, team: string, note: string, player: Prospect | null, forfeited?: boolean) => {
      if (forfeited) {
        return `
          <div class="pick-row">
            <div class="pick-number">${escapeHtml(pickNum)}</div>
            <span class="logo-chip"></span>
            <div class="team-name muted">Forfeited</div>
            <div class="player-name muted">${escapeHtml(note)}</div>
          </div>
        `;
      }

      const playerLabel = player ? `${player.name} (${formatProspectMeta(player)})` : "-";

      // Phone layout: one short line per pick, so 32 rows fit on one screen.
      const recipients = team.split(MULTI_RECIPIENT_SEPARATOR);
      const shortTeam =
        recipients.length > 1 ? recipients.map((name) => abbrevForTeamName(name) ?? name).join("/") : team;
      const viaTeam = note.match(/^\(via ([^,)]+)/)?.[1];
      const shortVia = viaTeam ? ` <span class="via">via ${escapeHtml(abbrevForTeamName(viaTeam) ?? viaTeam)}</span>` : "";
      const shortPlayer = player
        ? `${escapeHtml(player.name)} <span class="via">${escapeHtml(player.pos)}</span>`
        : "-";

      return `
        <div class="pick-row${note ? " has-note" : ""}">
          <div class="pick-number">${escapeHtml(pickNum)}</div>
          ${logoTag(team)}
          <div class="team-name">
            <span class="wide-only">${escapeHtml(team)}</span>
            <span class="phone-only">${escapeHtml(shortTeam)}${shortVia}</span>
          </div>
          <div class="player-name">
            <span class="wide-only">${escapeHtml(playerLabel)}</span>
            <span class="phone-only">${shortPlayer}</span>
          </div>
          ${note ? `<div class="pick-note">${escapeHtml(note)}</div>` : ""}
        </div>
      `;
    };

    const round1Rows = draftPicks.map((p) => renderRow(p.pick, p.team, p.note, p.player)).join("");
    const round2Rows = round2Picks
      .map((p) => renderRow(p.pick, p.team, p.note, p.player, p.forfeited))
      .join("");

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${DRAFT_YEAR} NHL Mock Draft</title>
  <style>
    * { box-sizing: border-box; }

    /* Each round is laid out as exactly one Letter page: the page box has a
       fixed height (11in minus the margins, less a hair so rounding can never
       spill onto an extra sheet) and its rows share that height equally. */
    @page { size: letter portrait; margin: 0.3in; }

    html, body {
      margin: 0;
      background: #fff;
      color: #333;
      font-family: Arial, Helvetica, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    body {
      width: 7.9in;
      margin: 0 auto;
    }

    .round-page {
      height: 10.3in;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      break-inside: avoid;
      break-after: page;
    }

    .round-page:last-of-type {
      break-after: auto;
    }

    h1 {
      margin: 0;
      font-size: 20px;
      font-weight: 400;
      text-align: center;
    }

    .rule-frame {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 0 0 6px;
    }

    .rule-frame::before,
    .rule-frame::after {
      content: "";
      flex: 1;
      height: 1px;
      background: #7b5ea7;
    }

    .subtitle {
      text-align: center;
      color: #6b6b75;
      font-size: 11px;
      margin-bottom: 8px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .pick-list {
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-rows: repeat(var(--rows), minmax(0, 1fr));
    }

    .pick-row {
      display: grid;
      grid-template-columns: 26px 22px 1fr 1.3fr;
      column-gap: 8px;
      align-items: center;
      align-content: center;
      padding: 0 4px;
      border-bottom: 1px solid #e3e3e8;
      min-height: 0;
      overflow: hidden;
    }

    .has-note .pick-number,
    .has-note .logo,
    .has-note .logo-pair,
    .has-note .logo-chip {
      grid-row: 1 / span 2;
    }

    .pick-number {
      font-weight: 800;
      color: #7b5ea7;
      text-align: center;
      font-size: 13px;
    }

    .logo,
    .logo-chip {
      width: 20px;
      height: 20px;
    }

    .logo-pair {
      display: grid;
      width: 20px;
      height: 22px;
    }

    .logo-pair img {
      width: 20px;
      height: 11px;
    }

    .logo-chip {
      background: #6b6b75;
      border-radius: 50%;
      display: inline-block;
    }

    .team-name,
    .player-name,
    .pick-note {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      line-height: 1.2;
    }

    .team-name {
      font-weight: 700;
      font-size: 11px;
    }

    .team-name.muted {
      color: #6b6b75;
    }

    /* On its own line across the team and player columns, so even the
       longest conditional-pick note fits without wrapping. */
    .pick-note {
      grid-column: 3 / -1;
      grid-row: 2;
      color: #6b6b75;
      font-size: 8px;
    }

    .player-name {
      font-size: 10.5px;
      color: #333;
    }

    .player-name.muted {
      color: #6b6b75;
      font-style: italic;
    }

    .print-actions {
      text-align: center;
      margin: 16px 0;
    }

    .print-actions button {
      background: #7b5ea7;
      color: #fff;
      border: none;
      border-bottom: 3px solid #5b3f8c;
      border-radius: 4px;
      padding: 10px 18px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      cursor: pointer;
    }

    .phone-only,
    .phone-bar {
      display: none;
    }

    .via {
      font-weight: 400;
      color: #6b6b75;
      font-size: 0.85em;
    }

    @media print {
      body { width: auto; }
      .print-actions { display: none; }
    }

    /* Phones: each round fills exactly one screen (and snaps to it), so one
       screenshot captures a whole round and a full-page capture gets both.
       Sizes scale with the screen height so 32 rows always fit. */
    @media screen and (max-width: 700px) {
      html {
        scroll-snap-type: y mandatory;
      }

      body {
        width: auto;
        --fs: min(11.5px, 1.6vh);
        --fs: min(11.5px, 1.6svh);
      }

      .print-actions,
      .wide-only,
      .pick-note {
        display: none;
      }

      .phone-only {
        display: inline;
      }

      .round-page {
        height: 100vh;
        height: 100svh;
        padding: 6px 8px 4px;
        scroll-snap-align: start;
        scroll-snap-stop: always;
      }

      h1 {
        font-size: calc(var(--fs) * 1.4);
      }

      .rule-frame {
        margin: 0 0 1px;
      }

      .subtitle {
        font-size: calc(var(--fs) * 0.8);
        margin-bottom: 2px;
      }

      .pick-row {
        grid-template-columns: calc(var(--fs) * 1.8) calc(var(--fs) * 1.7) 1fr 1.3fr;
        column-gap: 6px;
        padding: 0 2px;
      }

      .has-note .pick-number,
      .has-note .logo,
      .has-note .logo-pair,
      .has-note .logo-chip {
        grid-row: auto;
      }

      .pick-number {
        font-size: calc(var(--fs) * 1.1);
      }

      .team-name,
      .player-name {
        font-size: var(--fs);
        line-height: 1.15;
      }

      .logo,
      .logo-chip,
      .logo-pair {
        width: calc(var(--fs) * 1.7);
        height: calc(var(--fs) * 1.45);
      }

      .logo-pair {
        grid-auto-flow: column;
        grid-auto-columns: 1fr;
      }

      .logo-pair img {
        width: 100%;
        height: 100%;
      }

      /* Shown only when this page is embedded in the site's full-screen
         viewer. Fades out so it stays out of the screenshot; a tap brings
         it back. */
      .embedded .phone-bar {
        display: flex;
        position: fixed;
        left: 8px;
        right: 8px;
        bottom: 10px;
        z-index: 10;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 8px 10px 8px 14px;
        border-radius: 8px;
        background: rgba(51, 51, 51, 0.92);
        color: #fff;
        font-size: 13px;
        transition: opacity 0.3s ease;
      }

      .embedded .phone-bar.hidden {
        opacity: 0;
        pointer-events: none;
      }

      .phone-bar button {
        flex: 0 0 auto;
        background: #7b5ea7;
        color: #fff;
        border: none;
        border-radius: 4px;
        padding: 8px 14px;
        font-weight: 700;
        font-size: 13px;
      }
    }
  </style>
</head>
<body>
  <div class="print-actions">
    <button onclick="window.print()">Print / Save PDF</button>
  </div>

  <div class="phone-bar" id="phone-bar">
    <span>${
      mockRounds === 2 && round2Picks.length > 0
        ? "Screenshot this screen, then swipe up for Round 2."
        : "Screenshot this screen to save your draft."
    } Tap to hide this bar.</span>
    <button type="button" id="phone-close">Close</button>
  </div>
  <script>
    (function () {
      if (window.parent === window) return;
      document.body.classList.add("embedded");
      var bar = document.getElementById("phone-bar");
      var timer;
      function show() {
        bar.classList.remove("hidden");
        clearTimeout(timer);
        timer = setTimeout(function () { bar.classList.add("hidden"); }, 4000);
      }
      document.getElementById("phone-close").addEventListener("click", function (event) {
        event.stopPropagation();
        window.parent.postMessage({ type: "${SAVE_VIEW_CLOSE_MESSAGE}" }, "*");
      });
      document.addEventListener("click", function () {
        if (bar.classList.contains("hidden")) show();
        else bar.classList.add("hidden");
      });
      show();
    })();
  </script>

  <div class="round-page">
    <div class="rule-frame"><h1>${DRAFT_YEAR} NHL Mock Draft</h1></div>
    <div class="subtitle">Round 1 &middot; Picks 1-32</div>
    <div class="pick-list" style="--rows: ${Math.max(draftPicks.length, 1)}">${round1Rows}</div>
  </div>

  ${
    mockRounds === 2 && round2Picks.length > 0
      ? `
    <div class="round-page">
      <div class="rule-frame"><h1>${DRAFT_YEAR} NHL Mock Draft</h1></div>
      <div class="subtitle">Round 2 &middot; Picks 33-64</div>
      <div class="pick-list" style="--rows: ${Math.max(round2Picks.length, 1)}">${round2Rows}</div>
    </div>
  `
      : ""
  }
</body>
</html>`;

    // Phones get a full-screen viewer inside the page: a Letter-sized tab is
    // unreadable there, and in-app browsers often refuse to open new tabs.
    if (window.matchMedia("(max-width: 700px)").matches) {
      setSaveViewHtml(html);
      return;
    }

    const draftWindow = window.open("", "_blank");

    if (draftWindow) {
      draftWindow.document.open();
      draftWindow.document.write(html);
      draftWindow.document.close();
      draftWindow.focus();
      return;
    }

    setSaveViewHtml(html);
  }, [draftPicks, mockRounds, round2Picks]);

  useEffect(() => {
    if (saveViewHtml === null) return;

    const onMessage = (event: MessageEvent) => {
      if (event.source !== saveViewFrameRef.current?.contentWindow) return;
      if (event.data?.type === SAVE_VIEW_CLOSE_MESSAGE) setSaveViewHtml(null);
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [saveViewHtml]);

  const matchingProspects = prospects.filter((p) => {
    const searchLower = search.toLowerCase();

    const matchesSearch =
      p.name.toLowerCase().includes(searchLower) ||
      p.pos.toLowerCase().includes(searchLower) ||
      p.league.toLowerCase().includes(searchLower) ||
      (p.team ?? "").toLowerCase().includes(searchLower);

    return matchesSearch && prospectMatchesPositionFilter(p, positionFilter);
  });

  const filteredProspects = matchingProspects.filter((p) => !takenProspects.has(p.rank));

  const draftedBy = new Map<number, { pick: number; team: string }>();
  [...draftPicks, ...round2Picks].forEach((p) => {
    if (p.player) draftedBy.set(p.player.rank, { pick: p.pick, team: p.team });
  });

  const comboRowTeamName = useCallback(
    (row: LotteryComboRow) => {
      if (!Number.isFinite(row.slot)) return "Redraw";
      return lotteryTeams[row.slot - 1]?.name ?? `Slot ${row.slot}`;
    },
    [lotteryTeams]
  );

  const filteredComboRows = useMemo(() => {
    const searchLower = lookupSearch.trim().toLowerCase();

    if (!searchLower) return comboRows;

    return comboRows.filter((row) => {
      const ballDashText = row.balls.join("-");
      const ballCommaText = row.balls.join(",");
      const ballSpaceText = row.balls.join(" ");
      const sequenceText = row.slotSequence === null ? "" : String(row.slotSequence);
      const teamName = comboRowTeamName(row);

      return (
        String(row.id).includes(searchLower) ||
        teamName.toLowerCase().includes(searchLower) ||
        String(row.slot).includes(searchLower) ||
        sequenceText.includes(searchLower) ||
        ballDashText.includes(searchLower) ||
        ballCommaText.includes(searchLower) ||
        ballSpaceText.includes(searchLower)
      );
    });
  }, [comboRows, comboRowTeamName, lookupSearch]);

  const formatRecord = (t: TeamStanding) => `${t.wins}-${t.losses}-${t.otLosses}`;
  const formatL10 = (t: TeamStanding) => `${t.l10Wins}-${t.l10Losses}-${t.l10OtLosses}`;
  const formatStreak = (t: TeamStanding) => (t.gamesPlayed === 0 ? "--" : `${t.streakCode}${t.streakCount}`);
  const formatPct = (t: TeamStanding) => (t.gamesPlayed === 0 ? "--" : t.pointPctg.toFixed(3).replace(/^0/, ""));

  const statHeaderRow = (
    <tr>
      <th style={{ width: 50 }}>Pick</th>
      <th>Team</th>
      <th>Record</th>
      <th>Pts</th>
      <th className="tint-col">PT%</th>
      <th>RW</th>
      <th className="tint-col">ROW</th>
      <th>Strk</th>
      <th>L10</th>
      <th>Odds</th>
      <th>#1 Ovr</th>
    </tr>
  );

  function PickTeamCell({ team }: { team: { name: string } }) {
    const overlayPick = round1PickByOriginalTeam.get(team.name);
    const displayTeam = overlayPick?.team ?? team.name;
    const displayNote = overlayPick?.note ?? "";
    // Only show the "*" heads-up when the condition exists but hasn't
    // actually transferred the pick yet - once it has, the arrow itself
    // already shows the recipient, so the asterisk would be redundant.
    const pendingTooltip = displayTeam === team.name ? round1ConditionTooltips.get(team.name) : undefined;

    if (pendingTooltip) {
      return (
        <Tooltip text={pendingTooltip}>
          <span className="team-cell">
            <TradedPickTeam team={displayTeam} note={displayNote} />
            <span className="condition-asterisk">*</span>
          </span>
        </Tooltip>
      );
    }

    return <TradedPickTeam team={displayTeam} note={displayNote} />;
  }

  function LotteryTeamRow({ team }: { team: (typeof lotteryTeams)[number] }) {
    const isP1 = pick1Winner === team.name;
    const isP2 = pick2Winner === team.name;
    const won = isP1 || isP2;
    const ballsDrawn = drawnBalls.length;
    const isAlive = ballsDrawn > 0 && ballsDrawn < 4 && aliveTeams.has(team.name);
    const isEliminated = ballsDrawn > 0 && ballsDrawn < 4 && !aliveTeams.has(team.name) && !lottoDone;
    const fourthBalls = possibleFourthBallsByTeam[team.name] ?? [];
    const standingsSlot = team.pick;
    const finalPick = currentPickByTeam.get(team.name) ?? standingsSlot;
    const movement = standingsSlot - finalPick;

    return (
      <tr key={team.abbrev} className={isAlive ? "lottery-row-alive" : isEliminated ? "lottery-row-eliminated" : ""}>
        <td>{lottoDone ? finalPick : standingsSlot}</td>
        <td>
          <span className="team-cell lottery-team-cell">
            <PickTeamCell team={team} />
            {isAlive && !lottoDone && <span className="pill pill-alive">Alive</span>}
            {isEliminated && <span className="pill pill-out">Out</span>}
            {won && lottoDone && (
              <span className="pill pill-won">Won pick {isP1 ? pick1AwardedSlot ?? 1 : pick2AwardedSlot ?? 2}</span>
            )}
            {lottoDone && movement !== 0 && (
              <span className={movement > 0 ? "pill pill-alive" : "pill pill-out"}>
                {movement > 0 ? `Up ${movement}` : `Down ${-movement}`}
              </span>
            )}
            {fourthBalls.length > 0 && (
              <span className="fourth-ball-row">
                {fourthBalls.map((ball) => (
                  <span key={ball} className="fourth-ball-chip">
                    Ball {ball}
                  </span>
                ))}
              </span>
            )}
          </span>
        </td>
        <td>{formatRecord(team)}</td>
        <td>{team.points}</td>
        <td className="tint-col">{formatPct(team)}</td>
        <td>{team.regulationWins}</td>
        <td className="tint-col">{team.row}</td>
        <td>{formatStreak(team)}</td>
        <td>{formatL10(team)}</td>
        <td>{team.odds}%</td>
        <td>{team.effectivePick1Odds}%</td>
      </tr>
    );
  }

  function NonLotteryTeamRow({ team }: { team: (typeof nonLotteryTeams)[number] }) {
    return (
      <tr key={team.abbrev}>
        <td>{team.pick}</td>
        <td>
          <span className="team-cell">
            <PickTeamCell team={team} />
          </span>
        </td>
        <td>{formatRecord(team)}</td>
        <td>{team.points}</td>
        <td className="tint-col">{formatPct(team)}</td>
        <td>{team.regulationWins}</td>
        <td className="tint-col">{team.row}</td>
        <td>{formatStreak(team)}</td>
        <td>{formatL10(team)}</td>
        <td>--</td>
        <td>--</td>
      </tr>
    );
  }

  // On the active draft board (round 1/2), the draft-toolbar's own heading
  // already identifies the page - repeating the big framed title + subtitle
  // + status line above it just pushes the board and prospect panel down
  // the page for no benefit, forcing a scroll before you can even draft.
  const showFullHeader = !(lottoPhase === "draft" && roundsSelected);
  const cameForMockDraft = pathname === "/draft" && lottoPhase === "lottery";

  return (
    <div className="container">
      {showFullHeader && (
        <>
          <div className="page-title-frame">
            <h1 className="page-title">
              {lottoPhase === "draft" || cameForMockDraft
                ? `${DRAFT_YEAR} Mock Draft`
                : `${DRAFT_YEAR} Draft Lottery Simulator`}
            </h1>
          </div>

          {/* The draft settings screen skips the subtitle and data status. */}
          {lottoPhase !== "draft" && (
            <>
              <p className="lottery-page-sub">
                {cameForMockDraft
                  ? `The mock draft starts from the lottery result, so the lottery comes first.`
                  : `Sim the ${DRAFT_YEAR} NHL Draft Lottery, then run your own mock draft!`}
              </p>
              <p className="status-line">
                {standingsFile?.provisional
                  ? `Projected order, seeded from last season's final standings. ${SEASON_LABEL} season not yet underway.`
                  : seasonComplete
                    ? `Final order. ${SEASON_LABEL} regular season complete.${standingsFile?.updated ? ` Standings last updated ${new Date(standingsFile.updated).toLocaleString()}.` : ""}`
                    : `Projected order. ${SEASON_LABEL} season in progress.${standingsFile?.updated ? ` Standings last updated ${new Date(standingsFile.updated).toLocaleString()}.` : ""}`}{" "}
                {csvStatus} {prospectStatus} {standingsFile ? "" : standingsStatus}
              </p>
            </>
          )}
        </>
      )}

      {lottoPhase === "lottery" && (
        <>
          {cameForMockDraft && (
            <div className="draft-prereq-note">
              <strong>Step 1: set the draft order.</strong>{" "}
              {lottoDone
                ? "The lottery is done. Hit Start Mock Draft below to begin picking."
                : "Hit Sim Lottery to run it instantly, or Draw Ball to draw it yourself. Start Mock Draft appears once both drawings are done."}
            </div>
          )}

          <div className="lottery-machine">
            <div className="lottery-machine-title">Lottery Draw</div>
            <div className="lottery-machine-phase">
              Drawing {currentDraw} of 2 &middot; Pick {currentTargetPick}
            </div>

            <div className="ball-display">
              {[0, 1, 2, 3].map((idx) =>
                drawnBalls[idx] !== undefined ? (
                  <DrawnBall key={idx} n={drawnBalls[idx]} isNew={newBallIdx === idx} />
                ) : (
                  <BallSlot key={idx} idx={idx} />
                )
              )}
            </div>

            <div className="combo-box">
              <div className="combo-label">Current combination</div>
              <div className="combo-numbers">{comboDisplay}</div>
            </div>

            <div className="result-banner">
              <div className="result-pick-label">{resultLabel}</div>
              {resultTeam && <div className="result-team-name">{resultTeam}</div>}
            </div>

            <div className="btn-row">
              <button
                className="btn"
                onClick={drawOneBall}
                disabled={drawnBalls.length >= 4 || lottoDone || comboRows.length === 0 || lotteryTeams.length === 0}
              >
                Draw Ball
              </button>
              <button
                className="btn btn-outline"
                onClick={simDraw}
                disabled={drawnBalls.length >= 4 || lottoDone || comboRows.length === 0 || lotteryTeams.length === 0}
              >
                Sim Lottery
              </button>
              <button
                className="btn btn-outline"
                onClick={() => setLookupOpen(true)}
                disabled={comboRows.length === 0 || lotteryTeams.length === 0}
              >
                Combo Lookup
              </button>
            </div>

            <div className="btn-row">
              <button className="btn btn-danger" onClick={resetLottery}>
                Reset
              </button>
              {lottoDone && (
                <button className="btn" onClick={() => setLottoPhase("draft")} disabled={prospects.length === 0}>
                  Start Mock Draft
                </button>
              )}
            </div>

            <div className="machine-help-text">
              {drawnBalls.length === 3 && !lottoDone
                ? "After three balls, alive teams show which fourth ball would complete their combination."
                : "Draw manually or sim the remaining balls."}
            </div>
          </div>

          <div className="stat-table-scroll">
            <table className="stat-table">
              <thead>{statHeaderRow}</thead>
              <tbody>
                {displayedLotteryTeams.map((team) => (
                  <LotteryTeamRow key={team.abbrev} team={team} />
                ))}
                <tr className="end-of-lottery-row">
                  <td colSpan={11}>End of Lottery</td>
                </tr>
                {nonLotteryTeams.map((team) => (
                  <NonLotteryTeamRow key={team.abbrev} team={team} />
                ))}
              </tbody>
            </table>
          </div>

          {advanceHistory.length > 0 && (
            <div className="advance-history-note">
              Under NHL rules, a team can move up in the draft order by winning a lottery drawing at most twice in
              any five-year span. Wins that count toward this year's lottery ({DRAFT_YEAR - 4}-{DRAFT_YEAR - 1}):{" "}
              {advanceHistory.map((h) => `${h.team} (${h.wins})`).join(", ")}. A team with one win can still move up
              this year.{" "}
              {teamsAtWinLimit.length > 0
                ? `${teamsAtWinLimit.join(", ")} already ${teamsAtWinLimit.length === 1 ? "has" : "have"} two, so a drawing won by ${teamsAtWinLimit.length === 1 ? "that team" : "one of those teams"} is redrawn.`
                : "No team has two yet, so every lottery team is eligible."}
            </div>
          )}
        </>
      )}

      {lottoPhase === "draft" && !roundsSelected && (
        <DraftSettings
          rounds={mockRounds}
          onRoundsChange={setMockRounds}
          teams={settingsTeams}
          controlledTeams={controlledTeams}
          onControlledTeamsChange={setControlledTeams}
          timerEnabled={timerEnabled}
          onTimerEnabledChange={setTimerEnabled}
          timerSeconds={timerSeconds}
          onTimerSecondsChange={setTimerSeconds}
          onStart={() => {
            setRoundsSelected(true);
            setCurrentRound(1);
            setDraftStarted(false);
          }}
        />
      )}

      {lottoPhase === "draft" && roundsSelected && currentRound === 1 && (
        <DraftRoom
          title={`${DRAFT_YEAR} Mock Draft · Round 1`}
          picks={draftPicks}
          isOnClock={(idx) => idx === currentPickIdx && !isDraftDone}
          onClockPick={isDraftDone ? undefined : curPick}
          isComplete={isDraftDone}
          completeTitle="Round 1 Complete"
          completeText="All 32 picks have been made."
          actions={
            <>
              <button className="btn btn-outline" onClick={() => setLottoPhase("lottery")}>
                Back to Lottery
              </button>
              <button className="btn btn-outline" onClick={autoPick} disabled={draftActionDisabled}>
                Auto-Pick Next
              </button>
              <button className="btn" onClick={autoPickAll} disabled={draftActionDisabled}>
                Auto-Pick All
              </button>
              <button className="btn btn-outline" onClick={copyResults}>
                {copyLabel}
              </button>
              <button className="btn btn-outline" onClick={saveDraft} disabled={draftPicks.length === 0}>
                Save Draft
              </button>
              {isDraftDone && mockRounds === 2 && (
                <button className="btn" onClick={() => setCurrentRound(2)}>
                  Continue to Round 2
                </button>
              )}
              {isDraftDone && mockRounds === 1 && (
                <button
                  className="btn btn-outline"
                  onClick={() => {
                    setMockRounds(2);
                    setCurrentRound(2);
                  }}
                >
                  Add Round 2
                </button>
              )}
              <button className="btn btn-danger" onClick={resetLottery}>
                New Simulation
              </button>
            </>
          }
          teamPicks={[...draftPicks, ...(mockRounds === 2 ? round2Picks.filter((p) => !p.forfeited) : [])].filter(
            (p) => p.team === curPick?.team
          )}
          prospects={filteredProspects}
          matchingProspects={matchingProspects}
          draftedBy={draftedBy}
          search={search}
          onSearchChange={setSearch}
          positionFilter={positionFilter}
          onPositionFilterChange={setPositionFilter}
          controlsDisabled={draftActionDisabled}
          onDraftProspect={(prospect) => safelyAssignPicks("manual", prospect)}
          draftDisabled={draftActionDisabled}
          isUserPick={userOnClock}
          clockSecondsLeft={clockSecondsLeft}
          awaitingStart={awaitingStart}
          onStartDraft={() => setDraftStarted(true)}
        />
      )}

      {lottoPhase === "draft" && roundsSelected && currentRound === 2 && (
        <DraftRoom
          title={`${DRAFT_YEAR} Mock Draft · Round 2`}
          picks={round2Picks}
          isOnClock={(idx) =>
            idx === round2PickIdx && !round2Picks[idx].forfeited && !round2Picks.every((p) => p.player || p.forfeited)
          }
          onClockPick={round2Picks.every((p) => p.player || p.forfeited) ? undefined : round2Picks[round2PickIdx]}
          isComplete={round2Picks.every((p) => p.player || p.forfeited)}
          completeTitle="Draft Complete"
          completeText="All picks have been made."
          actions={
            <>
              <button className="btn btn-outline" onClick={() => setCurrentRound(1)}>
                Back to Round 1
              </button>
              <button
                className="btn btn-outline"
                onClick={() => safelyAssignRound2Picks("auto-next")}
                disabled={round2Picks.every((p) => p.player || p.forfeited)}
              >
                Auto-Pick Next
              </button>
              <button
                className="btn"
                onClick={() => safelyAssignRound2Picks("auto-all")}
                disabled={round2Picks.every((p) => p.player || p.forfeited)}
              >
                Auto-Pick All
              </button>
              <button className="btn btn-outline" onClick={copyResults}>
                {copyLabel}
              </button>
              <button className="btn btn-outline" onClick={saveDraft}>
                Save Draft
              </button>
              <button className="btn btn-danger" onClick={resetLottery}>
                New Simulation
              </button>
            </>
          }
          teamPicks={[...draftPicks, ...round2Picks.filter((p) => !p.forfeited)].filter(
            (p) => p.team === round2Picks[round2PickIdx]?.team
          )}
          prospects={filteredProspects}
          matchingProspects={matchingProspects}
          draftedBy={draftedBy}
          search={search}
          onSearchChange={setSearch}
          positionFilter={positionFilter}
          onPositionFilterChange={setPositionFilter}
          controlsDisabled={false}
          onDraftProspect={(prospect) => safelyAssignRound2Picks("manual", prospect)}
          draftDisabled={false}
          isUserPick={userOnClock}
          clockSecondsLeft={clockSecondsLeft}
          awaitingStart={awaitingStart}
          onStartDraft={() => setDraftStarted(true)}
        />
      )}

      {saveViewHtml !== null && (
        <div className="save-view">
          <iframe ref={saveViewFrameRef} title={`${DRAFT_YEAR} NHL Mock Draft`} srcDoc={saveViewHtml} />
          <button type="button" className="save-view-close btn btn-outline" onClick={() => setSaveViewHtml(null)}>
            Close
          </button>
        </div>
      )}

      {lookupOpen && (
        <div className="modal-overlay" onClick={() => setLookupOpen(false)}>
          <div className="modal-panel" onClick={(event) => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div className="modal-title">Lottery Combination Lookup</div>
                <div className="modal-subtitle">Search by team, slot, combination ID, sequence number, or balls.</div>
              </div>
              <button className="btn btn-danger" onClick={() => setLookupOpen(false)}>
                Close
              </button>
            </div>

            <div className="modal-search">
              <input
                className="form-input"
                placeholder="Search combos, teams, balls, or IDs"
                value={lookupSearch}
                onChange={(event) => setLookupSearch(event.target.value)}
                autoFocus
              />
              <div style={{ color: "var(--color-text-muted)", fontSize: "var(--font-size-sm)", whiteSpace: "nowrap" }}>
                {filteredComboRows.length} / {comboRows.length} combos
              </div>
            </div>

            <div className="modal-body">
              <table className="stat-table">
                <thead>
                  <tr>
                    <th style={{ width: 70 }}>ID</th>
                    <th style={{ width: 160 }}>Balls</th>
                    <th>Team</th>
                    <th style={{ width: 80 }}>Slot</th>
                    <th style={{ width: 100 }}>Sequence</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredComboRows.map((row) => {
                    const isRedraw = !Number.isFinite(row.slot);
                    return (
                      <tr key={`${row.id}-${row.balls.join("-")}`}>
                        <td>{row.id}</td>
                        <td className="combo-balls" style={{ fontWeight: 700, color: "var(--color-purple)" }}>
                          {row.balls.map((ball) => String(ball).padStart(2, "0")).join(" - ")}
                        </td>
                        <td style={{ color: isRedraw ? "var(--color-danger)" : "var(--color-text)", fontWeight: 700 }}>
                          {comboRowTeamName(row)}
                        </td>
                        <td>{isRedraw ? "--" : row.slot}</td>
                        <td>{row.slotSequence ?? "--"}</td>
                      </tr>
                    );
                  })}
                  {filteredComboRows.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ padding: 28, textAlign: "center", color: "var(--color-text-muted)" }}>
                        No combinations match that search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
