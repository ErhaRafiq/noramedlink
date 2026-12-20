import { awardMessage, countdown, faceFor, formatScore, timer } from "./logic";

describe("streak helpers", () => {
  it("splits seconds into hours and minutes and never goes negative", () => {
    expect(countdown(3 * 3600 + 25 * 60 + 9)).toEqual({ hours: 3, minutes: 25 });
    expect(countdown(-50)).toEqual({ hours: 0, minutes: 0 });
  });
  it("formats scores and timers", () => {
    expect(formatScore(1240)).toBe("1,240");
    const start = "2026-01-01T10:00:00Z";
    expect(timer(start, new Date("2026-01-01T10:02:05Z").getTime())).toBe("02:05");
  });
  it("words the toast", () => {
    expect(awardMessage("start", "Sara", true)).toBe("On time with Sara");
    expect(awardMessage("start", "Sara", false)).toBe("Visit started with Sara");
  });
  it("gives the same face for the same id", () => {
    expect(faceFor(7)).toEqual(faceFor(7));
  });
});
