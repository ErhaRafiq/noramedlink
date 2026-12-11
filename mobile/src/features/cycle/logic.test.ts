import { EMPTY_LOG, logPayload, shiftMonth, toggle, validateLengths, validateLog } from "./logic";

describe("cycle logic", () => {
  it.each([
    ["28", "5", null],
    ["15", "1", null],
    ["90", "15", null],
    ["14", "5", "Usual cycle length must be between 15 and 90 days."],
    ["91", "5", "Usual cycle length must be between 15 and 90 days."],
    ["28", "0", "Usual period length must be between 1 and 15 days."],
    ["28", "16", "Usual period length must be between 1 and 15 days."],
    ["abc", "5", "Usual cycle length must be between 15 and 90 days."],
  ])("checks the usual lengths %s / %s", (cycle, period, expected) => {
    expect(validateLengths(cycle, period)).toBe(expected);
  });

  it("limits temperature to 34 to 42 and a note to 500 characters", () => {
    expect(validateLog({ ...EMPTY_LOG, temperature: "36.6" })).toBeNull();
    expect(validateLog({ ...EMPTY_LOG, temperature: "33.9" })).toMatch(/between 34 and 42/);
    expect(validateLog({ ...EMPTY_LOG, temperature: "42.1" })).toMatch(/between 34 and 42/);
    expect(validateLog({ ...EMPTY_LOG, note: "x".repeat(501) })).toMatch(/500/);
    expect(validateLog({ ...EMPTY_LOG, note: "x".repeat(500) })).toBeNull();
  });

  it("builds the payload the server expects, with empty values as null", () => {
    expect(logPayload(EMPTY_LOG)).toEqual({ flow: null, symptoms: [], moods: [], temperature_c: null, note: null });
    expect(
      logPayload({ flow: "heavy", symptoms: ["cramps"], moods: ["calm"], temperature: "36.7", note: " hi " }),
    ).toEqual({
      flow: "heavy",
      symptoms: ["cramps"],
      moods: ["calm"],
      temperature_c: 36.7,
      note: "hi",
    });
  });

  it("toggles a choice and moves between months", () => {
    expect(toggle(["a"], "b")).toEqual(["a", "b"]);
    expect(toggle(["a", "b"], "a")).toEqual(["b"]);
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });
});
