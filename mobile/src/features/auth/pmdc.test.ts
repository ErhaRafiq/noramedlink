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
    ["905733-01-M", "905733-01-M"], // a sub-number before the ending, confirmed ACTIVE on the live register
    ["905733-01-m", "905733-01-M"],
    ["905733/01/M", "905733-01-M"],
    ["0905733-01-M", "905733-01-M"], // leading zero on the main number is dropped, as usual
  ])("writes %p in the register's form", (raw, expected) => {
    expect(normalizePmdc(raw)).toBe(expected);
  });

  it("keeps the sub-number's own leading zero, unlike the main number", () => {
    expect(normalizePmdc("905733-1-M")).toBe("905733-1-M");
    expect(normalizePmdc("905733-01-M")).toBe("905733-01-M");
  });

  it.each([
    [""],
    ["12345"],
    ["P"],
    ["12345-X"],
    ["0-P"],
    ["12345678-P"],
    ["abc"],
    ["12345-PP"],
    ["905733-1234-M"], // sub-number too long
    ["905733-01-MM"], // not a known ending
  ])("rejects %p", (raw) => {
    expect(normalizePmdc(raw)).toBeNull();
  });

  it("recognises the numbers reserved for demo accounts", () => {
    expect(isReservedPmdc("9900001-P")).toBe(true);
    expect(isReservedPmdc("12345-P")).toBe(false);
    expect(isReservedPmdc("nonsense")).toBe(false);
  });
});
