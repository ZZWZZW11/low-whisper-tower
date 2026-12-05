import type { Daypart } from "./daylight.ts";

// Native world pixels. Rendering and all receivers read the very same periodic cloud plate.
export const CLOUD_W = 448, CLOUD_H = 320;
const CELL = 2, COLS = CLOUD_W / CELL, ROWS = CLOUD_H / CELL, TAU = Math.PI * 2;
export const wrap = (v: number, span: number) => ((v % span) + span) % span;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => { const k = clamp(v); return k * k * (3 - 2 * k); };
export const skies = {
  morning:   { speed: 14, extinction: .56, shade: .16, wind: .75, gustPeriod: 10, still: 4.5 },
  afternoon: { speed: 56, extinction: .83, shade: .32, wind: 1,   gustPeriod: 8,  still: 4.25 },
  night:     { speed: 8,  extinction: .64, shade: 0,   wind: .38, gustPeriod: 14, still: 6.5 },
} as const;

let field: Uint8Array | undefined;
function cloudField() {
  if (field) return field;
  const data = new Uint8Array(COLS * ROWS);
  // Two uneven shoulders, scalloped bays and a detached wisp. Both seams join exactly.
  for (let j = 0; j < ROWS; j++) {
    const a = TAU * j / ROWS;
    const ridge = 144 + 42 * Math.sin(a + .35) + 17 * Math.cos(3 * a) + 7 * Math.sin(7 * a);
    const west = 91 + 17 * Math.sin(2 * a - .7) + 11 * Math.cos(5 * a);
    const east = 109 + 20 * Math.cos(2 * a + .3) + 9 * Math.sin(6 * a);
    for (let i = 0; i < COLS; i++) {
      const x = i * CELL, dx = wrap(x - ridge + CLOUD_W / 2, CLOUD_W) - CLOUD_W / 2;
      const edge = dx < 0 ? west : east;
      const bank = smooth((edge + 24 - Math.abs(dx)) / 49);
      const scallop = .88 + .10 * Math.cos(TAU * x / CLOUD_W * 2 - a) + .02 * Math.sin(4 * a);
      const skirt = smooth(1 - Math.abs(dx - east - 32) / 29) * (.12 + .21 * Math.cos(a - .8) ** 2);
      data[j * COLS + i] = Math.round(255 * Math.max(bank * scallop, skirt));
    }
  }
  return field = data;
}
export function coverAtRest(x: number, y: number) {
  return cloudField()[Math.floor(wrap(y, CLOUD_H) / CELL) * COLS + Math.floor(wrap(x, CLOUD_W) / CELL)] / 255;
}
export const cloudScroll = (part: Daypart, t: number) => wrap(Math.floor(t * skies[part].speed), CLOUD_W);
export const cloudCover = (part: Daypart, t: number, x: number, y: number) => coverAtRest(x - cloudScroll(part, t), y);
export const directLight = (part: Daypart, t: number, x: number, y: number) => 1 - skies[part].extinction * cloudCover(part, t, x, y);

// The gust front runs obliquely along the bank: neighboring reeds never all bend on one frame.
export function gustPhase(part: Daypart, t: number, x: number, y: number) {
  return wrap(t / skies[part].gustPeriod - x / CLOUD_W - y / 690 + .63, 1);
}
export function windAt(part: Daypart, t: number, x: number, y: number) {
  const pulse = Math.sin(Math.PI * gustPhase(part, t, x, y)) ** 4;
  return skies[part].wind * (.14 + .86 * pulse);
}

// App lifetime, not map lifetime. No animation loop, React rerenders, or save fields.
export class WeatherClock {
  private elapsed = 0;
  private since: number | null = null;
  connect() {
    const pause = () => {
      if (this.since !== null) this.elapsed += (performance.now() - this.since) / 1000;
      this.since = null;
    };
    const visibility = () => {
      if (document.hidden) pause();
      else this.since ??= performance.now();
    };
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => { document.removeEventListener("visibilitychange", visibility); pause(); };
  }
  read(part: Daypart, still: boolean) {
    if (still) return skies[part].still;
    const t = this.elapsed + (this.since === null ? 0 : (performance.now() - this.since) / 1000);
    return Math.floor(t * 8) / 8;
  }
}
