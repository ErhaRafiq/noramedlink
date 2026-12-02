import { domainOf, linePoints, ticks, xAt, yAt, type Plot } from "./chart-math";

const plot: Plot = { width: 320, height: 160, left: 30, right: 10, top: 10, bottom: 20 };

describe("chart maths", () => {
  it("gives a range that holds every value with air around it", () => {
    const d = domainOf([80, 120, null])!;
    expect(d.min).toBeLessThan(80);
    expect(d.max).toBeGreaterThan(120);
  });

  it("never gives a zero-height range, even for one value or all equal", () => {
    for (const values of [[100], [100, 100, 100]]) {
      const d = domainOf(values)!;
      expect(d.max).toBeGreaterThan(d.min);
    }
  });

  it("has no range when nothing could be read", () => {
    expect(domainOf([])).toBeNull();
    expect(domainOf([null, null])).toBeNull();
  });

  it("puts the first reading at the left edge, the last at the right, and a lone one in the middle", () => {
    expect(xAt(0, 5, plot)).toBe(30);
    expect(xAt(4, 5, plot)).toBe(310);
    expect(xAt(0, 1, plot)).toBe(170);
  });

  it("puts a higher value higher up (a smaller y)", () => {
    const d = { min: 0, max: 100 };
    expect(yAt(100, d, plot)).toBe(10);
    expect(yAt(0, d, plot)).toBe(140);
    expect(yAt(75, d, plot)).toBeLessThan(yAt(25, d, plot));
  });

  it("splits a line where a reading could not be read, instead of drawing through the gap", () => {
    const d = { min: 0, max: 200 };
    const segments = linePoints([100, 110, null, 120], d, plot);
    expect(segments.map((s) => s.map((p) => p.index))).toEqual([[0, 1], [3]]);
  });

  it("gives round tick values from the bottom to the top", () => {
    expect(ticks({ min: 60, max: 140 })).toEqual([60, 100, 140]);
  });
});
