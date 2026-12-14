# Changelog

Versions are `MAJOR.MINOR.PATCH`. The current version lives in
`package.json` and is shown in the site footer.

- **MAJOR** - a new draft year or a full redesign.
- **MINOR** - a new feature, page, or change in how the sim behaves.
- **PATCH** - a bug fix, styling tweak, wording change, or hand-edited data
  (prospects, traded picks).

Every code, logic, or styling change bumps the version and gets an entry
here. Automated standings updates (`chore: update standings`) do not.

Versions before 2.5.0 were assigned retroactively from the commit history.

## 2.15.1 - 2026-12-13
Mobile fixes (desktop unchanged):
- Draft room action buttons wrap onto extra rows instead of a sideways
  swipe row that hid most of them.
- Combo Lookup popup fits small phones: Close stays on screen, smaller
  title, combinations on one line.
- Lottery balls stay inside the card on the smallest phones.
- Bigger tap areas for the favorite star and Select All / Clear.
- Header shows "NHL Mock Draft" on phones so the name isn't cut off.
- Prospect Rankings shows position, league and team under each name on
  phones instead of in columns off-screen.

## 2.15.0 - 2026-12-13
- Theme setting moved from the footer to a sun/moon button at the right end
  of the header, next to the menu button on mobile. The site still follows
  the browser's light/dark setting until the button is clicked; a click
  saves the opposite theme.

## 2.14.1 - 2026-12-13
- Prospect Rankings: the last-updated date is now a badge right under the
  page title instead of small grey text.

## 2.14.0 - 2026-12-13
- Dark mode. Follows the browser's light/dark setting by default; a Theme
  setting in the footer can force Light or Dark (saved in the browser). Team
  logos get a thin light outline in dark mode so dark logos stay visible.

## 2.13.0 - 2026-12-13
- Prospect rankings updated: 99 players, ordered by average rank across
  Daily Faceoff, THN/Ferrari, TSN/Button and Tankathon, with Sundström moved
  to 5th and Joseph to 7th. 10 new players added with Elite Prospects links.
- Prospect Rankings page shows when the rankings were last updated.

## 2.12.1 - 2026-11-20
- Prospect rankings combined with a second ranking list: 89 players, hand-set
  top 20, the rest by average rank across both lists. Leagues and teams
  updated to this season (e.g. DuPont at Michigan/NCAA); 9 new players added
  with Elite Prospects links.

## 2.12.0 - 2026-11-20
- Draft order (lottery pool and picks 17-32) is ranked by points percentage
  instead of raw points, so teams that have played more or fewer games are
  compared fairly mid-season. Same order once the season is complete.

## 2.11.0 - 2026-10-20
- When a computer-controlled team has the first pick, the draft room opens
  paused with a Start Draft button, so you can look over the board and set
  favorites before the computer teams begin picking.

## 2.10.3 - 2026-10-20
- Copy Results lists only picks that have been made, and includes round 2
  only in a two-round mock (it used to list every undrafted pick, including
  round 2 in a one-round mock).

## 2.10.2 - 2026-10-20
- Draft strip uses first initial and last name ("C - A. Joseph") so names
  fit; full names stay in the results and team panel.

## 2.10.1 - 2026-10-20
- Drafted players show their position first, e.g. "C - Alexis Joseph", in
  the draft strip, round results and team panel. Strip cells are a little
  wider, and hovering one shows the full name.

## 2.10.0 - 2026-10-20
- Every prospect row has its own Draft button; players are no longer
  selected first.
- Star players as favorites (saved in the browser). Board toggles: Drafted
  adds already-taken players back in with who took them, Favorites shows
  only starred players; they can be combined.
- The team panel now lists the on-the-clock team's drafted and upcoming
  picks; Auto-Pick Next moved up next to Auto-Pick All.

## 2.9.3 - 2026-10-20
- Start Draft button moved to the top of the draft settings screen.

## 2.9.2 - 2026-10-20
- Pages, the draft settings screen and each draft round open at the top
  instead of at the previous scroll position.
- Draft-order strip keeps the last pick fully in view, with the pick on the
  clock right after it; the on-the-clock cell is outlined and darker.
- Draft settings screen drops the subtitle and data status line.

## 2.9.1 - 2026-10-20
- Thinner underline on the lottery ball numbers.

## 2.9.0 - 2026-10-20
- Draft settings screen: rounds, a pick timer (off by default, 60 seconds when
  on), and a team picker laid out one division per row. Teams you don't
  select pick automatically.
- Auto-picks vary from run to run within limits: in round 1 no more than 5
  spots past the best available and no deeper than the 3rd-best at a
  position; round 2 allows 8 spots and the 4th-best, rarely. The top
  prospect still goes 1st about 99.9% of the time.
- Lottery balls restyled after the NHL's white ping pong balls.
- Bolder page titles.
- Alexis Joseph moved from 4th to 2nd in the prospect rankings.

## 2.8.0 - 2026-10-20
- Mock draft redesign: draft-order strip across the top that follows the pick
  on the clock; prospect board with position tabs and search; on-the-clock
  team panel with that team's other picks. Fits on one screen on desktop.
  Flat layout, no boxes inside boxes. Draft behavior is unchanged.
- Site font switched to Arial.
- Lottery card flattened (no nested boxes).

## 2.7.1 - 2026-10-20
- Toronto's 2027 first-round pick now goes to Philadelphia outright, no
  longer shown as split between Philadelphia and Boston.
- Add Vercel Analytics (committed separately as 318b2bd without a version
  bump; recorded here).

## 2.7.0 - 2026-10-10
- Save Draft on phones opens a full-screen view where each round fills exactly
  one screen, so a single screenshot captures a round. It opens inside the
  page, so it also works in in-app browsers that block new tabs.
- If a desktop browser blocks the new tab, Save Draft now shows the same
  in-page view instead of downloading an HTML file.

## 2.6.0 - 2026-10-09
- Footer: "Contact support" link that opens an X direct message to the site's
  account.

## 2.5.1 - 2026-10-09
- Printable draft (Save Draft): each round now fits on exactly one Letter
  page, with long pick notes on their own line instead of wrapping.
- Printable draft shows both logos for a pick split between two teams.

## 2.5.0 - 2026-10-09
- Show the site version in the footer; add this changelog.

## 2.4.1 - 2026-10-09
- Fix the lottery standings table showing the wrong team beside each record
  after a drawing. Rows now keep their own team, and the table re-sorts into
  the final draft order with "Won pick" and "Up/Down" badges once the
  lottery is done.

## 2.4.0 - 2026-10-09
- Mock Draft now tells visitors to run the lottery first, with a step-1
  callout that updates once the lottery is done.
- Lottery Sim subtitle spells out the flow: sim the lottery, then mock draft.

## 2.3.2 - 2026-10-09
- Team logos render about 20% larger.

## 2.3.1 - 2026-10-09
- Correct the lottery win-limit note: one prior win leaves a team eligible;
  only a team already at two is blocked.

## 2.3.0 - 2026-10-09
- Public launch at hockeylotto.com.
- Remove the manual "Update standings" control and its backend.
- Credit Tankathon in the footer.
- Show Toronto's first-round pick as split between Philadelphia and Boston,
  with both logos.
- Move the lottery win-limit note below the standings and explain the rule.
- Mobile: wrap "Ball N" chips under the team name; fix the End of Lottery
  divider.

## 2.2.1 - 2026-10-03
- Fix 404 when refreshing or directly opening any page other than the home
  page.

## 2.2.0 - 2026-10-02
- Prospect names link to their Elite Prospects profile.

## 2.1.0 - 2026-10-01
- Password-gated "Update standings" control in the footer (removed in 2.3.0).

## 2.0.1 - 2026-10-01
- Draft board fits without scrolling; Draft button moved above Auto-Pick
  Next.
- Standings refresh schedule targeted around game times.

## 2.0.0 - 2026-09-30
- Move the sim to the 2027 NHL Draft.
- Automatic standings updates from the NHL.
- Lottery pool decided by playoff position; standings use the NHL's
  tiebreak procedure; picks 17-32 follow playoff results.
- Traded and conditional picks shown in both rounds.
- Tankathon-inspired redesign with team logos and a mobile menu.
- New pages: Prospect Rankings, Full Order, Pick Odds.

## 1.2.0 - 2026-06-23
- Post-lottery update for the 2026 draft: final draft order, updated
  prospects, lottery disabled.

## 1.1.0 - 2026-05-20
- Updated prospects and team order.

## 1.0.1 - 2026-05-10
- New title and favicon; draft board and lottery spacing fixes.

## 1.0.0 - 2026-05-07
- Initial release: 2026 NHL Draft Lottery simulator and mock draft.
