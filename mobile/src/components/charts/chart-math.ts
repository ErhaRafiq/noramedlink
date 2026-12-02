/** Scaling for a line chart: where each reading lands in the drawing. No drawing code here, so it can be tested. */

export type Domain = { min: number; max: number };

/** A y-range that holds every value with some air above and below (never zero height). */
export function domainOf(values: (number | null)[], padding = 0.15): Domain | null {
  const numbers = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (numbers.length === 0) return null;
  const low = Math.min(...numbers);
  const high = Math.max(...numbers);
  const span = high - low || Math.max(Math.abs(high) * 0.1, 1);
  return { min: Math.floor(low - span * padding), max: Math.ceil(high + span * padding) };
}

export type Plot = { width: number; height: number; left: number; right: number; top: number; bottom: number };

export function xAt(index: number, count: number, plot: Plot): number {
  const inner = plot.width - plot.left - plot.right;
  return count <= 1 ? plot.left + inner / 2 : plot.left + (inner * index) / (count - 1);
}

export function yAt(value: number, domain: Domain, plot: Plot): number {
  const inner = plot.height - plot.top - plot.bottom;
  const ratio = (value - domain.min) / (domain.max - domain.min || 1);
  return plot.top + inner * (1 - ratio);
}

/** The points of a line, skipping readings that could not be read; `breaks` marks where a gap splits the line. */
export function linePoints(
  values: (number | null)[],
  domain: Domain,
  plot: Plot,
): { x: number; y: number; index: number }[][] {
  const segments: { x: number; y: number; index: number }[][] = [];
  let current: { x: number; y: number; index: number }[] = [];
  values.forEach((value, index) => {
    if (value === null || !Number.isFinite(value)) {
      if (current.length) segments.push(current);
      current = [];
      return;
    }
    current.push({ x: xAt(index, values.length, plot), y: yAt(value, domain, plot), index });
  });
  if (current.length) segments.push(current);
  return segments;
}

export function ticks(domain: Domain, count = 3): number[] {
  return Array.from({ length: count }, (_, i) =>
    Math.round(domain.min + ((domain.max - domain.min) * i) / (count - 1)),
  );
}
