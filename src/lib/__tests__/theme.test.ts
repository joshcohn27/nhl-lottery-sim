import { describe, expect, it } from "vitest";
import { resolveTheme } from "../theme";

describe("resolveTheme", () => {
  it("follows the browser when set to system", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });

  it("uses an explicit choice regardless of the browser", () => {
    expect(resolveTheme("dark", false)).toBe("dark");
    expect(resolveTheme("light", true)).toBe("light");
  });
});
