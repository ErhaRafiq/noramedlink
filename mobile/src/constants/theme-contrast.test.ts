import { Colors, type Palette } from "./theme";

/** WCAG 2.x relative luminance and contrast ratio. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const backgrounds = ["background", "surface", "surfaceSoft"] as const;
const textColours = ["text", "textMuted", "primary", "success", "warning", "danger"] as const;

describe.each([["light"], ["dark"]] as const)("%s theme contrast (WCAG AA)", (mode) => {
  const palette: Palette = Colors[mode];

  it.each(textColours.flatMap((fg) => backgrounds.map((bg) => [fg, bg] as const)))(
    "%s text on %s is at least 4.5:1",
    (fg, bg) => {
      expect(contrast(palette[fg], palette[bg])).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("the text on a primary button is at least 4.5:1", () => {
    expect(contrast(palette.onPrimary, palette.primary)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(["surface", "background"] as const)("the edge of a field on %s is at least 3:1", (bg) => {
    expect(contrast(palette.borderStrong, palette[bg])).toBeGreaterThanOrEqual(3);
  });
});

it("measures contrast the way the standard does", () => {
  expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
  expect(contrast("#777777", "#FFFFFF")).toBeCloseTo(4.48, 1);
});
