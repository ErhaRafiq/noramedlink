import { scaleOf, TEXT_SCALES } from "./text-scale";

describe("text scale", () => {
  it("falls back to the default for anything unknown", () => {
    expect(scaleOf(null)).toBe("normal");
    expect(scaleOf("huge")).toBe("normal");
    expect(scaleOf("larger")).toBe("larger");
  });
  it("only ever grows the text", () => {
    expect(TEXT_SCALES.every((s) => s.scale >= 1)).toBe(true);
  });
});
