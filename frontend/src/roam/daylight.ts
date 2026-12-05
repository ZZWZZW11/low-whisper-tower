import { TILE, maps, type MapDef, type Prop } from "./world.ts";
import { directLight } from "./weather.ts";

export const dayparts = ["morning", "afternoon", "night"] as const;
export type Daypart = (typeof dayparts)[number];
export const LIGHT_KEY = "jeekathon.whisperclock.light.v1"; // A display preference, not game progress.
export function readDaypart(value: string | null): Daypart {
  return dayparts.find((p) => p === value) ?? "morning";
}
// The same sun vector drives exterior cast shadows and the slant of window light.
export const daylight = {
  morning: { label: "上午", dx: -0.42, dy: 0.24, beamLength: 34, beamSlant: -19, beamPower: 0.25, fire: 0.30,
    grade: [1, 1, 1, 0, 0, 0], sky: ["#c8d4c5", "#d7d9bd", "#e3d8b5"] },
  afternoon: { label: "下午", dx: 0.73, dy: 0.34, beamLength: 54, beamSlant: 33, beamPower: 0.36, fire: 0.34,
    grade: [1.07, 0.91, 0.73, 13, 7, 11], sky: ["#bac8c6", "#e3c1a2", "#efd09e"] },
  night: { label: "晚上", dx: 0, dy: 0, beamLength: 21, beamSlant: -4, beamPower: 0.14, fire: 1,
    grade: [0.46, 0.55, 0.70, 7, 13, 25], sky: ["#24374e", "#32495f", "#506577"] },
} as const;
export type Pane = { x: number; y: number; w: number; h: number; sill: number };
export const postsOf = (x: number, w: number) => Array.from({ length: 5 }, (_, i) => Math.round(x + 8 + ((w - 19) * i) / 4));
export function facadePanes(x: number, y: number, w: number, h: number): Pane[] {
  const posts = postsOf(x, w);
  return [0, 3].map((i) => {
    const left = posts[i] + 3, gap = posts[i + 1] - left, sill = gap < 13 ? 1 : 2;
    const width = Math.min(24, Math.round(w * 0.16), gap - 2 * (sill + 1));
    return { x: left + Math.round((gap - width) / 2), y: Math.round(y + h * 0.36 + 8 + Math.min(13, h * 0.12)), w: width, h: Math.min(17, Math.round(h * 0.2)), sill };
  });
}
export const BEAM_PAD = 20, BEAM_Y = 2 * TILE;
export function roomWindows(m: MapDef): number[] {
  const xs: number[] = [];
  if (m.id !== "town") for (let x = 3; x < m.w - 3; x += 7) xs.push(x * TILE);
  return xs;
}
export type WindowLight = { x: number; wx: number; wy: number; light: number };
// Interiors are magnified relative to the street. Project each window back to its own facade.
export function windowLights(m: MapDef): WindowLight[] {
  if (m.id === "town") return [];
  const wall = maps.town.props.find(p => p.kind === m.id)!;
  return roomWindows(m).map(x => ({ x,
    wx: wall.x * TILE + (x + 13) / (m.w * TILE) * wall.w * TILE,
    wy: (wall.y + wall.h) * TILE, light: 1,
  }));
}
export function sampleWindows(windows: WindowLight[], part: Daypart, t: number) {
  for (const win of windows) win.light = directLight(part, t, win.wx, win.wy);
}
export type LampKind = "street" | "window" | "table" | "sconce" | "fire";
// (x,y) is the emitter in world pixels; the separate ellipse is where its light lands.
export type Lamp = { kind: LampKind; x: number; y: number; gx: number; gy: number; rx: number; ry: number; owner?: Prop; pane?: Pane };
export function facadeLights(id: string, x: number, y: number, w: number, h: number, owner?: Prop): Lamp[] {
  if (id !== "inn" && id !== "herbs") return [];
  return facadePanes(x, y, w, h).map((pane) => {
    const cx = Math.round(pane.x + pane.w / 2);
    return { kind: "window", owner, pane, x: cx, y: Math.round(pane.y + pane.h / 2),
      gx: cx, gy: y + h + 2, rx: Math.round(6 + pane.w * 0.8), ry: Math.round(4 + pane.h * 0.45) };
  });
}
export function streetLamp(x: number, y: number, footY: number, small = false, owner?: Prop): Lamp {
  return { kind: "street", x, y, gx: x, gy: footY + 2, rx: small ? 22 : 47, ry: small ? 7 : 23, owner };
}
export const HEARTH_RX = 44, HEARTH_RY = 22;
export function hearth(p: Prop): Lamp {
  const x = (p.x + p.w / 2) * TILE, foot = (p.y + p.h) * TILE;
  return { kind: "fire", x, y: foot - 13, gx: x, gy: foot + 4, rx: HEARTH_RX, ry: HEARTH_RY, owner: p };
}
export function lampsOf(m: MapDef): Lamp[] {
  const out: Lamp[] = [];
  for (const p of m.props) {
    const x = p.x * TILE, y = p.y * TILE, w = p.w * TILE, h = p.h * TILE;
    if (m.id === "town") {
      if (p.kind === "lamp") out.push(streetLamp(x + 8, y - 12, y + h - 1, false, p));
      else out.push(...facadeLights(p.kind, x, y, w, h, p));
    } else if (p.kind === "fire") out.push(hearth(p));
    else if ((m.id === "herbs" && p.kind === "counter") || ((m.id === "hall" || m.id === "watch") && p.kind === "desk")) {
      const cx = x + Math.round(w * 0.76), cy = y + Math.round(h * 0.44);
      out.push({ kind: "table", owner: p, x: cx, y: cy - 4, gx: cx, gy: y + h + 1, rx: 29, ry: 16 });
    }
  }
  if (m.id === "mill") {
    const door = m.doors[0], x = (door.x + 1.65) * TILE, y = door.y * TILE + 3;
    out.push({ kind: "sconce", x: Math.round(x), y, gx: Math.round(x), gy: y - 12, rx: 30, ry: 21 });
  }
  return out;
}
export function power(kind: LampKind, part: Daypart) {
  return kind === "fire" ? daylight[part].fire : part !== "night" ? 0 : kind === "window" ? 0.71 : 1;
}
// Sample at the interpolated foot, on exactly the same ellipses as the visible pools.
export function actorLight(part: Daypart, lamps: Lamp[], windows: WindowLight[], px: number, py: number, outdoorLight = 1) {
  let lampLevel = 0, windowLevel = 0;
  for (const l of lamps) {
    const q = 1 - ((px - l.gx) / l.rx) ** 2 - ((py - l.gy) / l.ry) ** 2;
    if (q > 0) lampLevel = Math.max(lampLevel, q * q * power(l.kind, part));
  }
  const { beamLength, beamSlant, beamPower } = daylight[part], t = (py - BEAM_Y) / beamLength;
  if (t >= 0 && t < 1) for (const { x, light } of windows) {
    const edge = 1 - Math.abs(px - (x + 13 + t * beamSlant)) / (11 + 2 * t);
    if (edge > 0) windowLevel = Math.max(windowLevel, Math.min(1, edge * 4) * (1 - 0.6 * t) * beamPower * light);
  }
  const warm = Math.round(Math.max(lampLevel, part === "night" ? 0 : windowLevel) * 6);
  if (warm) return warm; // Clouds never dim an artificial source.
  if (part === "night") return windowLevel > .085 ? -4 : 0; // moonbeam, not lamplight
  return -Math.round((1 - outdoorLight) * 3);
}
