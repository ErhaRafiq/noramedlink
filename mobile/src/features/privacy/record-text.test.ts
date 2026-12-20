import { buildRecordText } from "./record-text";

describe("buildRecordText", () => {
  it("says not recorded instead of guessing", () => {
    const text = buildRecordText({ name: "Sara", entries: [], body: null, medicines: [], today: "1 Jan 2026" });
    expect(text).toContain("Health record: Sara");
    expect(text).toContain("Allergies\n  not recorded");
    expect(text).toContain("Weight: not recorded");
    expect(text).not.toMatch(/undefined|null/);
  });
});
