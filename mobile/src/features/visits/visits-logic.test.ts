import { canCancel, countdown, isLive, progress, validLatitude, validLongitude } from "./logic";
import { aVisit } from "./test-backend";

describe("home visit logic", () => {
  it("knows which visits are still live", () => {
    for (const s of ["offered", "accepted", "en_route", "arrived", "completed"])
      expect(isLive({ status: s })).toBe(true);
    for (const s of ["closed", "cancelled", "declined", "no_doctor_found", "expired", "referred_emergency"])
      expect(isLive({ status: s })).toBe(false);
  });
  it("lets the patient cancel only before the doctor arrives", () => {
    expect(["offered", "accepted", "en_route"].every((s) => canCancel({ status: s }))).toBe(true);
    expect(["arrived", "completed", "closed", "expired"].some((s) => canCancel({ status: s }))).toBe(false);
  });
  it("counts down to the end of the answer window and never goes below zero", () => {
    const now = Date.parse("2026-01-01T10:00:00Z");
    expect(countdown("2026-01-01T10:03:05Z", now)).toBe("3:05");
    expect(countdown("2026-01-01T09:59:00Z", now)).toBe("0:00");
    expect(countdown(null, now)).toBe("0:00");
  });
  it("marks the steps reached", () => {
    const steps = progress(aVisit({ accepted_at: "2026-01-01T10:00:00Z" }));
    expect(steps.map((s) => s.done)).toEqual([true, true, false, false, false, false]);
  });
  it("checks typed coordinates", () => {
    expect(validLatitude("33.69")).toBe(true);
    expect(validLatitude("91")).toBe(false);
    expect(validLatitude("")).toBe(false);
    expect(validLatitude("abc")).toBe(false);
    expect(validLongitude("-180")).toBe(true);
    expect(validLongitude("181")).toBe(false);
  });
});
