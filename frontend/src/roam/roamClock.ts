import type { Daypart } from "./daylight.ts";

// Minutes after midnight. This clock belongs to the preview, not the story calendar.
export const STOPPED_MINUTE = 3 * 60 + 12;
// Both dials start at six o'clock. Negative SVG rotation moves the bob right.
export const deflectionRotation = (danger: number) => -Math.min(100, Math.max(0, danger));
const ranges: Record<Daypart, readonly [number, number]> = {
  morning: [8 * 60, 12 * 60 - 1],
  afternoon: [15 * 60 + 12, 18 * 60 - 1],
  night: [20 * 60, 24 * 60 - 1],
};
const MINUTE_MS = 2000;

export class RoamClock {
  private accrued = 0;
  private since: number | null;
  private part: Daypart;
  private readonly now: () => number;
  constructor(part: Daypart, running = true, now = () => performance.now()) {
    this.part = part;
    this.now = now;
    this.since = running ? now() : null;
  }
  private elapsed() {
    return this.accrued + (this.since === null ? 0 : this.now() - this.since);
  }
  setRunning(on: boolean) {
    if (on === (this.since !== null)) return;
    this.accrued = this.elapsed();
    this.since = on ? this.now() : null;
  }
  select(part: Daypart) {
    if (this.part === part) return;
    this.part = part;
    this.accrued = 0;
    if (this.since !== null) this.since = this.now();
  }
  minute() {
    const [first, last] = ranges[this.part];
    return Math.min(last, first + Math.floor(this.elapsed() / MINUTE_MS));
  }
  nextChangeMs() {
    return this.since === null || this.minute() === ranges[this.part][1]
      ? null : Math.ceil(MINUTE_MS - this.elapsed() % MINUTE_MS);
  }
}

export const dial = { x: 55, y: 86, r: 16, towerW: 112, towerH: 144 } as const;
export function handMount(x: number, y: number, w: number, h: number) {
  const sx = w / dial.towerW, sy = h / dial.towerH;
  return { x: x + (dial.x - dial.r) * sx, y: y + (dial.y - dial.r) * sy, sx, sy };
}
export function handAngles(minute: number = STOPPED_MINUTE) {
  return { hour: (minute % 720) * Math.PI / 360, minute: (minute % 60) * Math.PI / 30 };
}
