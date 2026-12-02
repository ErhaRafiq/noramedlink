import { isReservedPmdc, normalizePmdc } from "./pmdc";

describe("normalizePmdc", () => {
  it.each([
    ["12345-P", "12345-P"],
    ["12345P", "12345-P"],
    ["12345/p", "12345-P"],
    ["12345 p", "12345-P"],
    ["  PMDC No: 12345-P  ", "12345-P"],
    ["Reg. # 1815 ajk", "1815-AJK"],
    ["00123-N", "123-N"], // the register has no leading zeros
    ["12345–P", "12345-P"], // a typographic dash
  ])("writes %p in the register's form", (raw, expected) => {
    expect(normalizePmdc(raw)).toBe(expected);
  });

  it.each([[""], ["12345"], ["P"], ["12345-X"], ["0-P"], ["12345678-P"], ["abc"], ["12345-PP"]])(
    "rejects %p",
    (raw) => {
      expect(normalizePmdc(raw)).toBeNull();
    },
  );

  it("recognises the numbers reserved for demo accounts", () => {
    expect(isReservedPmdc("9900001-P")).toBe(true);
    expect(isReservedPmdc("12345-P")).toBe(false);
    expect(isReservedPmdc("nonsense")).toBe(false);
  });
});
