import { TILE, dirs, pass, path, portal, type Face, type MapDef, type Point, type Prop } from "./world.ts";
import type { FigurePose } from "./walkerArt";

export type Seat = {
  id: string;
  place: MapDef["id"];
  face: Face;
  foot: Point; // Render anchor in world pixels. Never a movement or save coordinate.
  depth: number;
  bounds: { x: number; y: number; w: number; h: number };
  access: Point[]; // Adjacent, walkable, non-portal cells, preferred approach first.
};
export type SeatRoute = { seat: Seat; landing: Point; steps: Face[] };
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const center = (n: number) => (n + .5) * TILE;
const layouts = new WeakMap<MapDef, Seat[]>();

function seatFacing(m: MapDef, p: Prop): Face {
  if (p.kind === "bench") return m.id === "hall" ? "up" : "down";
  const table = m.props.find(t => t.kind === "dining" && p.x >= t.x && p.x < t.x + t.w &&
    (t.y === p.y + 1 || t.y + t.h === p.y));
  return table && table.y < p.y ? "up" : "down";
}
export function seatsOf(m: MapDef): Seat[] {
  const cached = layouts.get(m);
  if (cached) return cached;
  const seats: Seat[] = [];
  for (const p of m.props) {
    if (p.kind !== "bench" && p.kind !== "stool") continue;
    const count = p.kind === "bench" ? 2 : 1, face = seatFacing(m, p);
    const span = p.w * TILE / count, top = p.y * TILE;
    for (let i = 0; i < count; i++) {
      const left = p.x * TILE + i * span, cx = left + span / 2;
      const cell = { x: Math.floor(cx / TILE), y: p.y };
      const side: Face = i === 0 ? "left" : "right";
      const order: Face[] = [face, side, side === "left" ? "right" : "left", face === "up" ? "down" : "up"];
      const access = order.map(f => ({ x: cell.x + dirs[f].x, y: p.y + dirs[f].y }))
        .filter(pt => pass(m, pt.x, pt.y) && !portal(m, pt));
      // For wide benches the other half-tile of the same seat is also a legal approach.
      // This lets people use either end of the bench without walking through its neighbour.
      const start = Math.floor(left / TILE), end = Math.ceil((left + span) / TILE);
      for (let x = start; x < end; x++) for (const f of order) {
        const pt = { x: x + dirs[f].x, y: p.y + dirs[f].y };
        if (pass(m, pt.x, pt.y) && !portal(m, pt) && !access.some(a => same(a, pt))) access.push(pt);
      }
      access.sort((a, b) => Math.abs(center(a.x) - cx) - Math.abs(center(b.x) - cx));
      seats.push({ id: `${m.id}:${p.kind}:${p.x},${p.y}:${i}`, place: m.id, face,
        foot: { x: cx, y: top + (face === "up" ? 9 : 19) }, depth: top + TILE - 1,
        bounds: { x: left, y: top, w: span, h: p.h * TILE }, access });
    }
  }
  layouts.set(m, seats);
  return seats;
}
export function seatAt(m: MapDef, x: number, y: number) {
  return seatsOf(m).find(({ bounds: b }) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
}
export function routeToSeat(m: MapDef, from: Point, seat: Seat): SeatRoute | undefined {
  if (m.id !== seat.place || portal(m, from) || !pass(m, from.x, from.y)) return;
  let best: SeatRoute | undefined;
  for (const landing of seat.access) {
    if (same(from, landing)) return { seat, landing, steps: [] };
    const steps = path(m, from, landing);
    if (steps.length && (!best || steps.length < best.steps.length)) best = { seat, landing, steps };
  }
  return best;
}
export function adjacentSeat(m: MapDef, from: Point, available: (seat: Seat) => boolean) {
  let found: Seat | undefined, nearest = Infinity;
  for (const seat of seatsOf(m)) {
    if (!available(seat) || !seat.access.some(pt => same(pt, from))) continue;
    const d = (center(from.x) - seat.foot.x) ** 2 + (center(from.y) - (seat.bounds.y + TILE / 2)) ** 2;
    if (d < nearest) { nearest = d; found = seat; }
  }
  return found;
}

// Shared by all actors in one scene. A claim is held from approach through the last rise frame.
export class SeatClaims {
  private readonly slots = new Map<string, { actor: string; state: "reserved" | "occupied" }>();
  available(seat: Seat, actor: string) { const c = this.slots.get(seat.id); return !c || c.actor === actor; }
  reserve(seat: Seat, actor: string) {
    if (!this.available(seat, actor)) return false;
    this.slots.set(seat.id, { actor, state: "reserved" }); return true;
  }
  occupy(seat: Seat, actor: string) {
    const c = this.slots.get(seat.id);
    if (c?.actor !== actor) return false;
    c.state = "occupied"; return true;
  }
  release(seat: Seat, actor: string) {
    if (this.slots.get(seat.id)?.actor === actor) this.slots.delete(seat.id);
  }
}
export type SeatVisual = Point & { face: Face; pose: FigurePose; depth: number };
const TRANSITION = 300;
export class ActorSeating {
  readonly actor: string;
  private readonly claims: SeatClaims;
  phase: "free" | "approaching" | "sitting" | "seated" | "rising" = "free";
  private route?: SeatRoute;
  private arrival: Face = "down";
  private amount = 0;
  private rest = 0;
  constructor(actor: string, claims: SeatClaims) { this.actor = actor; this.claims = claims; }
  get seat() { return this.route?.seat; }
  get onSeat() { return this.phase !== "free" && this.phase !== "approaching"; }
  approach(route: SeatRoute) {
    if (this.onSeat) return false;
    this.cancelApproach();
    if (!this.claims.reserve(route.seat, this.actor)) return false;
    this.route = route; this.phase = "approaching"; return true;
  }
  arrive(at: Point, face: Face) {
    if (this.phase !== "approaching" || !this.route || !same(at, this.route.landing)) return false;
    if (!this.claims.occupy(this.route.seat, this.actor)) { this.reset(); return false; }
    this.arrival = face; this.amount = 0; this.rest = 0; this.phase = "sitting"; return true;
  }
  cancelApproach() { if (this.phase === "approaching") this.reset(); }
  rise() { if (this.onSeat) this.phase = "rising"; }
  reset() {
    if (this.route) this.claims.release(this.route.seat, this.actor);
    this.route = undefined; this.phase = "free"; this.amount = this.rest = 0;
  }
  tick(ms: number, still: boolean) {
    if (this.phase === "sitting") {
      this.amount = still ? 1 : Math.min(1, this.amount + ms / TRANSITION);
      if (this.amount === 1) this.phase = "seated";
    } else if (this.phase === "rising") {
      this.amount = still ? 0 : Math.max(0, this.amount - ms / TRANSITION);
      if (this.amount === 0) this.reset();
    } else if (this.phase === "seated" && !still) this.rest = (this.rest + ms) % 2400;
  }
  visual(still: boolean): SeatVisual | undefined {
    if (!this.onSeat || !this.route) return;
    const { seat, landing } = this.route, a = this.amount, blend = a * a * (3 - 2 * a);
    const x = center(landing.x) + (seat.foot.x - center(landing.x)) * blend;
    const y = center(landing.y) + (seat.foot.y - center(landing.y)) * blend;
    const pose: FigurePose = a < .17 ? "stand" : a < .63 ? "bend" :
      this.phase === "seated" && !still && this.rest >= 900 && this.rest < 1580 ? "seatBreath" : "seat";
    return { x, y, pose, face: a < .14 ? this.arrival : seat.face,
      depth: a <= .02 ? y + .2 : Math.max(y + .2, seat.depth) };
  }
}
