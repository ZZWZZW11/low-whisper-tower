// Ambient geometry is measured in world pixels; it never writes to ground, solid or the save.
import { TILE as T, type MapDef, type Face, type Point } from "./world.ts";

import { BEAM_PAD, BEAM_Y, HEARTH_RX, HEARTH_RY, hearth, roomWindows } from "./daylight.ts";
import { windAt, wrap as mod } from "./weather.ts";

// Match the existing street prop (32×32 plus foliage) and forest plate in paint.ts.
export const streetPineSize = { w: 46, h: 57 } as const;
export const forestPineSize = { w: 28, h: 34 } as const;
export type Motif =
  | "pine"
  | "forestPine"
  | "flag"
  | "flower"
  | "fronds"
  | "grass"
  | "reed"
  | "current"
  | "foam"
  | "ring"
  | "fire"
  | "glow"
  | "steam"
  | "herbs"
  | "paper"
  | "sun"
  | "barsLight"
  | "mote"
  | "flour"
  | "wet"
  | "butterfly"
  | "bird"
  | "flight"
  | "dust"
  | "bent";
export type Anchor = {
  kind: Motif;
  x: number;
  y: number;
  depth: number;
  seed: number;
};
const groundDepth = -999;
// Retain the original town painting's deterministic distribution of forest and ground detail.
export function fieldNoise(x: number, y: number) {
  let n = Math.imul(x + 871, 374761393) + Math.imul(y + 231, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function hash(x: number, y: number) {
  const n = Math.imul(x + 17, 374761393) ^ Math.imul(y + 43, 668265263);
  return (Math.imul(n ^ (n >>> 13), 1274126177) >>> 0) / 4294967296;
}
export function anchors(m: MapDef): Anchor[] {
  const out: Anchor[] = [];
  const add = (kind: Motif, x: number, y: number, depth = groundDepth) =>
    out.push({ kind, x, y, depth, seed: hash(x, y) });
  for (const p of m.props) {
    const x = p.x * T,
      y = p.y * T,
      w = p.w * T,
      h = p.h * T,
      z = y + h - 1.5;
    switch (p.kind) {
      case "pine":
        add("pine", x - 7, y - 25, y + h - 2);
        break;
      case "bunting":
        add("flag", x + 3, y - 18, z);
        break;
      case "planter":
        add("flower", x, y - 4, z);
        break;
      case "flowers":
        add("fronds", x, y, z);
        break;
      case "reed":
        add("reed", x + 1, y + 1, z);
        break;
      case "well":
        add("ring", x + 6, y + 9, z);
        break;
      case "fire": {
        const l = hearth(p);
        add("fire", x + 8, y + 6, z);
        add("glow", l.gx - HEARTH_RX, l.gy - HEARTH_RY);
        break;
      }
      case "bar":
        add("steam", x + Math.floor(w * 0.7) - 4, y - 17, z);
        break;
      case "desk":
        if (m.id === "watch") add("paper", x + Math.round(w * 0.24), y + 1, z);
        break;
      case "rack":
        if (m.id === "herbs") add("herbs", x + 10, y - 4, z);
        break;
      case "wheel":
        add(
          "wet",
          Math.round(x + w * 0.5) - 12,
          Math.round(y + h * 0.55) + 8,
          z + 1,
        );
        break;
    }
  }
  if (m.id === "town") {
    // The distant belt stays behind buildings and underneath the existing weather layer.
    for (let y = 1; y < m.h; y += 2)
      for (let x = 0; x < m.w - 1; x += 2)
        if (m.ground[y * m.w + x] === "forest" && fieldNoise(x, y) > 0.23)
          add("forestPine", x * T, y * T - 10, -999.9 + y / m.h * .05);
    let foam: Point | undefined,
      nearest = Infinity;
    const mill = m.props.find((p) => p.kind === "mill")!;
    for (let y = 0; y < m.h; y++)
      for (let x = 0; x < m.w; x++) {
        const i = y * m.w + x,
          t = m.ground[i],
          n = hash(x, y);
        if (t === "river") {
          if (n < 0.23) add("current", x * T, y * T + 2);
          const dist =
            (x + 0.5 - (mill.x + 0.44)) ** 2 +
            (y + 0.5 - (mill.y + mill.h - 1.44)) ** 2;
          if (dist < nearest) {
            nearest = dist;
            foam = { x, y };
          }
        }
        if (t === "shore" && y % 2 === 0 && x < 15) add("reed", x * T, y * T);
        if (t === "grass" && !m.solid[i] && n < 0.043)
          add("grass", x * T + 2, y * T + 3);
      }
    if (foam) add("foam", foam.x * T, foam.y * T + 3);
    const bed = m.props.find((p) => p.kind === "planter" && p.x === 37)!;
    add("butterfly", bed.x * T + 6, bed.y * T - 5, (bed.y + 1) * T);
  } else {
    for (const x of roomWindows(m)) {
      add(m.id === "watch" ? "barsLight" : "sun", x - BEAM_PAD, BEAM_Y);
      if (m.id === "herbs" || m.id === "mill")
        add(m.id === "mill" ? "flour" : "mote", x, BEAM_Y, 67);
    }
    if (m.id === "herbs") {
      add("grass", 4 * T, 5 * T);
      add("butterfly", 4 * T + 3, 4 * T, 5 * T + 1);
    }
    if (m.id === "mill") add("flour", 77, 82, 111);
  }
  return out;
}
// Neutral, three eastward bends and three westward bends. Grass and flags feel the same front.
export function pinePose(t: number, x: number, wind: number, reach = 3) {
  const bend = Math.round(reach * (.29 + .71 * wind) * Math.sin(t * 1.45 - x * .006));
  return bend < 0 ? 3 - bend : bend;
}
export function pose(a: Anchor, t: number, still: boolean, wind?: number) {
  if (still) return 0;
  const phase = a.seed * 6.28;
  switch (a.kind) {
    case "pine": case "forestPine":
      return pinePose(t, a.x, wind ?? windAt("morning", t, a.x, a.y), a.kind === "pine" ? 3 : 1);
    case "flag":
    case "fronds":
    case "flower":
    case "reed":
    case "grass":
    case "herbs":
      return Math.min(
        7,
        Math.floor((wind ?? windAt("morning", t, a.x, a.y)) * (6.5 + 1.35 * Math.sin(t * 2 + phase))),
      );
    case "paper":
      return Math.max(
        0,
        Math.round(7 * (1 - Math.abs(mod(t + 1, 9) - 4) / 1.4)),
      );
    case "sun":
    case "barsLight":
      return 0; // Static window geometry; the facade's incident light sets its opacity.
    case "ring":
      return Math.min(7, Math.floor(mod(t + phase, 5) * 4));
    case "foam":
    case "wet":
      return Math.floor(t / 0.185) % 8;
    case "butterfly":
      return Math.min(7, Math.floor(mod(t + a.seed * 7, 5) * 2.4));
    default:
      return (
        Math.floor(
          t * (a.kind === "steam" ? 2.4 : a.kind === "fire" ? 7 : 3.5) + phase,
        ) % 8
      );
  }
}
export type Flock = {
  x: number;
  y: number;
  count: number;
  started: number;
  dx: number;
  dy: number;
  near: boolean;
};
export function flocks(id: string): Flock[] {
  return id === "town"
    ? [
        [39, 14, 3],
        [15, 27, 2],
      ].map(([x, y, count]) => ({
        x,
        y,
        count,
        started: -Infinity,
        dx: 0,
        dy: 0,
        near: false,
      }))
    : [];
}
// Trigger only on entering the radius; a return requires BOTH a 20s absence and a clear perch.
export function updateFlock(f: Flock, t: number, p: Point) {
  const dx = f.x - p.x,
    dy = f.y - p.y,
    dist = Math.hypot(dx, dy),
    near = dist <= 2;
  if (Number.isFinite(f.started) && t - f.started >= 21.5 && !near)
    f.started = -Infinity;
  if (!Number.isFinite(f.started) && near && !f.near) {
    f.started = t;
    f.dx = dist ? dx / dist : 1;
    f.dy = dist ? dy / dist : 0;
  }
  f.near = near;
}
export type Track = {
  kind: "dust" | "bent";
  x: number;
  y: number;
  time: number;
};
export function footfall(
  m: MapDef,
  from: Point,
  to: Point,
  face: Face,
  step: number,
  time: number,
): Track | undefined {
  if (
    Math.abs(to.x - from.x) + Math.abs(to.y - from.y) !== 1 ||
    m.solid[to.y * m.w + to.x] ||
    m.doors.some((d) => d.x === to.x && d.y === to.y)
  )
    return;
  const t = m.ground[to.y * m.w + to.x];
  if (t !== "grass" && !(t === "road" && (step % 5 === 0 || step % 5 === 2)))
    return;
  return {
    kind: t === "grass" ? "bent" : "dust",
    x: to.x * T + 3 + (face === "left" ? 4 : face === "right" ? -4 : 0),
    y: to.y * T + 3 + (face === "up" ? 4 : face === "down" ? -4 : 0),
    time,
  };
}
