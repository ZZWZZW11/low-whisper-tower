// World coordinates are foot cells. Portals are floor, but never shortcuts in click paths.
export const TILE = 16;
export const FREE_SLOT = "jeekathon.whisperclock.freewalk.v1";
export const KEY = "jeekathon.whisperclock.roam.v1";
export type Room = "herbs" | "inn" | "watch" | "hall" | "mill";
export type Place = "town" | Room;
export type Face = "up" | "down" | "right" | "left";
export type Point = { x: number; y: number };
export type Save = Point & { v: 1; place: Place; face: Face };
export type Ground =
  | "forest"
  | "river"
  | "shore"
  | "grass"
  | "road"
  | "square"
  | "deck"
  | "wood"
  | "flag"
  | "court"
  | "wall"
  | "sill";
export type Prop = {
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
};
export type Door = Point & { to: Place; land: Point; face: Face };
export type MapDef = {
  id: Place;
  w: number;
  h: number;
  ground: Ground[];
  solid: Uint8Array;
  props: Prop[];
  doors: Door[];
};
export const names: Record<Place, string> = {
  town: "寂钟镇",
  herbs: "白芷堂",
  inn: "半盏酒馆",
  watch: "巡查所",
  hall: "镇公所",
  mill: "河畔旧磨坊",
};
export const rooms: Room[] = ["herbs", "inn", "watch", "hall", "mill"];
export const dirs: Record<Face, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};
export const fresh = (): Save => ({
  v: 1,
  place: "town",
  x: 44,
  y: 19,
  face: "up",
});
const mk = (id: Place, w: number, h: number, t: Ground): MapDef => ({
  id,
  w,
  h,
  ground: Array(w * h).fill(t),
  solid: new Uint8Array(w * h),
  props: [],
  doors: [],
});
const rect = (
  m: MapDef,
  x: number,
  y: number,
  w: number,
  h: number,
  fn: (i: number) => void,
) => {
  for (let j = y; j < y + h; j++)
    for (let k = x; k < x + w; k++)
      if (k >= 0 && j >= 0 && k < m.w && j < m.h) fn(j * m.w + k);
};
function floor(
  m: MapDef,
  x: number,
  y: number,
  w: number,
  h: number,
  t: Ground,
) {
  rect(m, x, y, w, h, (i) => {
    m.ground[i] = t;
    m.solid[i] = (["forest", "river", "shore", "wall"] as Ground[]).includes(t)
      ? 1
      : 0;
  });
}
function put(
  m: MapDef,
  kind: string,
  x: number,
  y: number,
  w: number,
  h: number,
  label?: string,
) {
  m.props.push({ kind, x, y, w, h, label });
  rect(m, x, y, w, h, (i) => (m.solid[i] = 1));
}
const town = mk("town", 84, 45, "forest");
town.solid.fill(1);
floor(town, 7, 5, 70, 34, "grass");
// A shallow inlet crossed by the mill's stones; the water itself is impassable.
for (let y = 0; y < town.h; y++) {
  const end =
    5 +
    Math.round(Math.sin(y * 0.19) * 1.8) +
    (y > 31 ? Math.floor((y - 31) * 1.2) : 0);
  floor(town, 0, y, end, 1, "river");
  floor(town, end, y, 1, 1, "shore");
  if (y >= 5 && y <= 38)
    floor(town, end + 1, y, Math.max(0, 9 - end), 1, "grass");
}
floor(town, 18, 22, 48, 4, "road");
floor(town, 34, 15, 22, 14, "square");
floor(town, 41, 29, 5, 10, "road");
floor(town, 26, 13, 4, 10, "road");
floor(town, 63, 13, 4, 11, "road");
floor(town, 62, 25, 5, 10, "road");
floor(town, 48, 32, 16, 3, "road");
floor(town, 48, 29, 3, 6, "road"); // Meet the south edge without overwriting the plaza paving.
// Below the mill the channel curves past the western lane.
for (let x = 5; x < 21; x++) {
  const y = 27 + Math.floor((x - 8) / 5);
  floor(town, x, y, 1, 1, "shore");
  floor(town, x, y + 1, 1, Math.max(1, 5 - Math.floor((x - 5) / 4)), "river");
}
floor(town, 9, 24, 12, 3, "road");
floor(town, 9, 21, 3, 5, "road");
floor(town, 19, 19, 4, 5, "road");
floor(town, 52, 18, 4, 4, "deck");
const sizes: Record<Room, [number, number]> = {
  herbs: [22, 16],
  inn: [26, 18],
  watch: [20, 16],
  hall: [24, 18],
  mill: [22, 18],
};
const exteriors: Record<Room, [number, number, number, number]> = {
  herbs: [23, 6, 10, 8],
  inn: [15, 12, 10, 8],
  watch: [59, 6, 11, 8],
  hall: [58, 25, 13, 8],
  mill: [7, 14, 7, 8],
};
const maps = {} as Record<Place, MapDef>;
maps.town = town;
for (const room of rooms) {
  const [w, h] = sizes[room],
    [x, y, bw, bh] = exteriors[room];
  const dx = x + Math.floor(bw / 2),
    dy = y + bh - 1;
  const m = mk(
    room,
    w,
    h,
    room === "watch" || room === "hall" ? "flag" : "wood",
  );
  maps[room] = m;
  floor(m, 0, 0, w, 2, "wall");
  floor(m, 0, h - 1, w, 1, "wall");
  floor(m, 0, 0, 1, h, "wall");
  floor(m, w - 1, 0, 1, h, "wall");
  const cx = Math.floor(w / 2);
  floor(m, cx, h - 1, 1, 1, "sill");
  put(town, room, x, y, bw, bh, names[room]);
  floor(town, dx, dy, 1, 1, "sill");
  town.doors.push({
    x: dx,
    y: dy,
    to: room,
    land: { x: cx, y: h - 2 },
    face: "up",
  });
  m.doors.push({
    x: cx,
    y: h - 1,
    to: "town",
    land: { x: dx, y: dy + 1 },
    face: "down",
  });
}
put(town, "tower", 41, 8, 7, 9);
put(town, "notice", 35, 18, 2, 1);
put(town, "bench", 35, 24, 3, 1);
put(town, "bell", 49, 17, 1, 1);
put(town, "lamp", 38, 17, 1, 1);
put(town, "lamp", 50, 25, 1, 1);
put(town, "cart", 23, 28, 3, 2);
put(town, "flowers", 30, 15, 2, 1);
put(town, "rack", 23, 14, 2, 1);
put(town, "barrels", 16, 20, 2, 1);
put(town, "boxes", 68, 14, 2, 1);
put(town, "bench", 68, 33, 3, 1);
put(town, "reed", 7, 27, 1, 1);
put(town, "roadpost", 30, 20, 1, 1);
put(town, "roadpost", 57, 20, 1, 1);
packPlaza();
function packPlaza() {
  for (const [x, y] of [
    [37, 16],
    [50, 16],
    [32, 20],
    [52, 26],
    [57, 15],
    [55, 30],
    [25, 11],
  ])
    put(town, "planter", x, y, 2, 1);
  for (const [x, y] of [
    [35, 15],
    [38, 15],
    [50, 14],
  ])
    put(town, "bunting", x, y, 1, 1);
  put(town, "well", 31, 27, 2, 2);
  put(town, "rack", 53, 22, 2, 1);
  put(town, "cart", 65, 35, 3, 2);
}
for (const [x, y] of [
  [12, 8],
  [18, 7],
  [34, 7],
  [36, 9],
  [51, 6],
  [53, 8],
  [72, 8],
  [75, 17],
  [72, 23],
  [74, 34],
  [54, 35],
  [34, 32],
  [31, 34],
  [25, 36],
  [19, 30],
  [14, 32],
  [39, 37],
  [69, 37],
])
  put(town, "pine", x, y, 2, 2);
const pack = (m: MapDef, items: [string, number, number, number, number][]) =>
  items.forEach((a) => put(m, ...a));
const herbs = maps.herbs;
floor(herbs, 1, 2, 6, 5, "court");
pack(herbs, [
  ["partition", 7, 2, 1, 5],
  ["partition", 1, 7, 4, 1],
  ["rack", 2, 3, 3, 1],
  ["drawers", 10, 2, 7, 2],
  ["desk", 18, 3, 2, 2],
  ["counter", 10, 7, 9, 1],
  ["bench", 3, 11, 4, 1],
  ["flowers", 18, 12, 2, 1],
]);
pack(maps.inn, [
  ["bar", 2, 6, 7, 2],
  ["shelf", 2, 2, 8, 2],
  ["barrels", 2, 9, 2, 1],
  ["fire", 20, 2, 3, 2],
  ["partition", 18, 7, 5, 1],
  ["dining", 6, 10, 4, 2],
  ["dining", 15, 11, 4, 2],
  ["stool", 7, 9, 1, 1],
  ["stool", 8, 12, 1, 1],
  ["stool", 16, 10, 1, 1],
  ["stool", 17, 13, 1, 1],
]);
pack(maps.watch, [
  ["archive", 2, 2, 8, 2],
  ["desk", 6, 7, 4, 2],
  ["bars", 13, 2, 1, 6],
  ["bars", 13, 8, 6, 1],
  ["cot", 16, 3, 2, 3],
  ["bench", 2, 11, 4, 1],
  ["boxes", 16, 12, 2, 1],
]);
pack(maps.hall, [
  ["partition", 1, 8, 9, 1],
  ["partition", 12, 8, 11, 1],
  ["desk", 4, 4, 6, 2],
  ["archive", 14, 2, 6, 2],
  ["flowers", 2, 9, 2, 1],
]);
// Mirror both rows about the two-cell opening and its runner (axis x = 11).
for (const y of [12, 14]) {
  for (const x of [2, 16]) put(maps.hall, "bench", x, y, 4, 1);
}
pack(maps.mill, [
  ["wheel", 1, 4, 3, 4],
  ["millstone", 9, 8, 4, 3],
  ["sacks", 5, 2, 4, 2],
  ["boxes", 17, 3, 3, 2],
  ["rack", 3, 12, 3, 1],
]);
floor(maps.mill, 15, 8, 5, 5, "deck");
export { maps };
export const pass = (m: MapDef, x: number, y: number) =>
  Number.isInteger(x) &&
  Number.isInteger(y) &&
  x >= 0 &&
  y >= 0 &&
  x < m.w &&
  y < m.h &&
  !m.solid[y * m.w + x];
export const portal = (m: MapDef, p: Point) =>
  m.doors.find((d) => d.x === p.x && d.y === p.y);
export function advance(s: Save, f: Face): Save {
  const m = maps[s.place],
    x = s.x + dirs[f].x,
    y = s.y + dirs[f].y;
  if (!pass(m, x, y)) return { ...s, face: f };
  const d = portal(m, { x, y });
  return d
    ? { v: 1, place: d.to, ...d.land, face: d.face }
    : { ...s, x, y, face: f };
}
export function path(m: MapDef, from: Point, to: Point): Face[] {
  if (!pass(m, to.x, to.y) || !pass(m, from.x, from.y)) return [];
  const start = from.y * m.w + from.x,
    end = to.y * m.w + to.x,
    prev = new Int32Array(m.w * m.h).fill(-1),
    how: Face[] = [],
    q = [start];
  prev[start] = start;
  for (let i = 0; i < q.length; i++) {
    const v = q[i];
    if (v === end) break;
    for (const f of Object.keys(dirs) as Face[]) {
      const x = (v % m.w) + dirs[f].x,
        y = Math.floor(v / m.w) + dirs[f].y,
        n = y * m.w + x;
      if (
        !pass(m, x, y) ||
        prev[n] !== -1 ||
        (n !== end && portal(m, { x, y }))
      )
        continue;
      prev[n] = v;
      how[n] = f;
      q.push(n);
    }
  }
  if (prev[end] === -1) return [];
  const out: Face[] = [];
  for (let n = end; n !== start; n = prev[n]) out.push(how[n]);
  return out.reverse();
}
export function readSave(raw: string | null): Save | null {
  try {
    const s = JSON.parse(raw ?? "null");
    if (
      s?.v !== 1 ||
      !Object.hasOwn(maps, s.place) ||
      !Object.hasOwn(dirs, s.face) ||
      !pass(maps[s.place as Place], s.x, s.y) ||
      portal(maps[s.place as Place], s)
    )
      return null;
    return { v: 1, place: s.place, x: s.x, y: s.y, face: s.face };
  } catch {
    return null;
  }
}
