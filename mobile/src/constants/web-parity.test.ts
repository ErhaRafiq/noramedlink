import { readFileSync } from "fs";
import { join } from "path";

import { Colors, Radius } from "./theme";

/**
 * The website's tokens live in tailwind.config.js and app/globals.css. The phone's live in theme.ts. This test reads the
 * website's files and fails if the two drift apart, so the app cannot quietly stop matching the site.
 */
const root = join(__dirname, "..", "..", "..");
const tailwind = readFileSync(join(root, "tailwind.config.js"), "utf8");
const css = readFileSync(join(root, "app", "globals.css"), "utf8");

const cssVar = (name: string) => new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css)?.[1]?.toUpperCase();
const same = (a: string, b: string | undefined) => expect(a.toUpperCase()).toBe(b);

describe("the phone's tokens match the website's", () => {
  it("colours", () => {
    same(Colors.light.background, cssVar("background"));
    same(Colors.light.surfaceSoft, cssVar("card-soft"));
    same(Colors.light.text, cssVar("primary-text"));
    same(Colors.light.textMuted, cssVar("secondary-text"));
    same(Colors.light.primary, cssVar("accent"));
    same(Colors.light.primaryEnd, cssVar("accent-end"));
    same(Colors.light.primaryDark, cssVar("accent-dark"));
    same(Colors.light.primarySoft, cssVar("accent-soft"));
    same(Colors.light.border, cssVar("border"));
    same(Colors.light.borderButton, cssVar("border-button"));
  });

  it("corner radii", () => {
    expect(tailwind).toMatch(/card:\s*"24px"/);
    expect(tailwind).toMatch(/control:\s*"16px"/);
    expect(Radius.card).toBe(24);
    expect(Radius.control).toBe(16);
  });
});
