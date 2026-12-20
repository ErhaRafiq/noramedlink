/** Small pure helpers for the streak screens. */

export function countdown(seconds: number): { hours: number; minutes: number } {
  const s = Math.max(0, Math.floor(seconds));
  return { hours: Math.floor(s / 3600), minutes: Math.floor((s % 3600) / 60) };
}

export function formatScore(n: number): string {
  return n.toLocaleString("en-US");
}

export function timer(since: string, nowMs: number): string {
  const s = Math.max(0, Math.floor((nowMs - new Date(since).getTime()) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** What the screen says about a result, for the toast. */
export function awardMessage(kind: "checkIn" | "start" | "complete", who: string, onTime?: boolean): string {
  if (kind === "checkIn") return `Checked in with ${who}`;
  if (kind === "start") return onTime ? `On time with ${who}` : `Visit started with ${who}`;
  return `Visit complete with ${who}`;
}

/** A face made from an id, so a person looks the same every time. */
export function faceFor(id: number) {
  const skins = ["#F5D0B0", "#E8B48A", "#C98D62", "#9B6540", "#6E4529"];
  const hairs = ["#2B1B12", "#4A2C1A", "#8A5A2B", "#1C1C28", "#B8541C"];
  const bgs = ["#E0E7FF", "#FCE7F3", "#DCFCE7", "#FEF3C7", "#E0F2FE", "#EDE9FE"];
  const styles = ["short", "long", "bun", "hijab"] as const;
  return {
    bg: bgs[id % bgs.length],
    skin: skins[(id * 3) % skins.length],
    hair: hairs[(id * 5) % hairs.length],
    style: styles[(id * 7) % styles.length],
  };
}
