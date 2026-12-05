import { TILE, type Prop } from "./world";
import { daylight, type Daypart } from "./daylight";
import { cast } from "./lightArt";
import { CLOUD_H, CLOUD_W, cloudScroll, coverAtRest, wrap } from "./weather";

type G = CanvasRenderingContext2D;
export function surface(w: number, h: number) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  return c;
}
export type Caster = { kind: "tower" | "pine" | "house" | "lamp"; x: number; foot: number; w: number; h: number };
export function caster(p: Prop): Caster | undefined {
  const x = (p.x + p.w / 2) * TILE, foot = (p.y + p.h) * TILE, w = p.w * TILE, h = p.h * TILE;
  if (p.kind === "tower") return { kind: "tower", x, foot, w, h };
  if (p.kind === "pine") return { kind: "pine", x, foot, w: w + 14, h: h + 25 };
  if (p.kind === "lamp") return { kind: "lamp", x, foot, w: 16, h: h + 23 };
  if (p.label) return { kind: "house", x, foot, w, h: h * .62 };
}
const casts = new Map<string, { image: HTMLCanvasElement; left: number }>();
// The caller owns opacity. Leave the surrounding canvas state intact.
export function drawCast(g: G, part: Daypart, p: Caster, light: number) {
  if (part === "night") return;
  const key = `${part}:${p.kind}:${p.w}:${p.h}`;
  let plate = casts.get(key);
  if (!plate) {
    const reach = daylight[part].dx * p.h, left = Math.floor(Math.min(0, reach) - p.w / 2) - 1;
    const image = surface(Math.ceil(Math.max(0, reach) + p.w / 2) - left + 2, Math.ceil(daylight[part].dy * p.h) + 1);
    cast(image.getContext("2d")!, part, p.kind, -left, 0, p.w, p.h);
    plate = { image, left }; casts.set(key, plate);
  }
  const opacity = g.globalAlpha;
  g.globalAlpha = opacity * light;
  g.drawImage(plate.image, Math.round(p.x) + plate.left, Math.round(p.foot));
  g.globalAlpha = opacity;
}

const banks = new Map<boolean, HTMLCanvasElement>();
export function cloudBank(moonlight = false) {
  const cached = banks.get(moonlight);
  if (cached) return cached;
  const bank = surface(CLOUD_W, CLOUD_H);
  const g = bank.getContext("2d")!, im = g.createImageData(CLOUD_W, CLOUD_H);
  for (let y = 0; y < CLOUD_H; y++) for (let x = 0; x < CLOUD_W; x++) {
    const i = (y * CLOUD_W + x) * 4;
    im.data[i] = moonlight ? 155 : 51; im.data[i + 1] = moonlight ? 191 : 65; im.data[i + 2] = moonlight ? 216 : 82;
    const cover = coverAtRest(x, y);
    // The base night palette is the overcast floor; light leaks through the gaps.
    im.data[i + 3] = Math.round(255 * (moonlight ? (1 - cover) ** 2 : cover));
  }
  g.putImageData(im, 0, 0);
  banks.set(moonlight, bank);
  return bank;
}

const gauze = new Map<string, HTMLCanvasElement>();
// Broken horizontal edges and overlapping densities rather than rectangular white bands.
export function mist(part: Daypart, strand: number) {
  const key = `${part}:${strand}`;
  const cached = gauze.get(key); if (cached) return cached;
  const c = surface(strand ? 122 : 91, strand ? 17 : 13), g = c.getContext("2d")!;
  g.fillStyle = part === "night" ? "#b4c7d0" : part === "morning" ? "#ecedd3" : "#e5cfb0";
  for (let x = 0; x < c.width; x += 2) {
    const u = x / c.width, taper = Math.sin(Math.PI * u) ** .76;
    const spine = c.height * .63 + 1.4 * Math.sin(u * 11 + strand);
    const rise = taper * (2.5 + 4 * (.5 + .5 * Math.sin(u * 15 - strand)) + 2 * u);
    for (let y = 0; y < c.height; y++) {
      const d = (y - spine) / (y < spine ? rise + .12 : 2.6 * taper + .12);
      const density = Math.max(0, 1 - d * d) * taper * (.58 + .20 * Math.sin(u * 13 + y * .2));
      const band = Math.round(density * 13);
      if (band) { g.globalAlpha = band / 13; g.fillRect(x, y, 2, 1); }
    }
  }
  gauze.set(key, c); return c;
}

const eddies = new Map<Daypart, HTMLCanvasElement>();
// A small, low curl at the waterwheel's tailrace; transparent tails keep it attached to the stream.
export function wheelSpray(part: Daypart) {
  const cached = eddies.get(part); if (cached) return cached;
  const c = surface(34, 16), g = c.getContext("2d")!;
  g.fillStyle = part === "night" ? "#b6cbd4" : part === "morning" ? "#e1e8cf" : "#ece0bc";
  for (let i = 0; i < 44; i++) {
    const u = i / 43, a = .8 + 5.8 * u, radius = 1.3 + 10 * u;
    const x = Math.round(16 + Math.cos(a) * radius + 5 * u), y = Math.round(8 + Math.sin(a) * radius * .40);
    g.globalAlpha = .28 * Math.sin(Math.PI * u);
    g.fillRect(x, y, 3 + Math.round(2 * u), 2);
  }
  eddies.set(part, c); return c;
}

let needles: HTMLCanvasElement | undefined;
// Three torn shafts through pine needles, incident from the upper right. No blur or post-effect.
export function pineLight() {
  if (needles) return needles;
  const c = surface(62, 54), g = c.getContext("2d")!;
  for (let j = 0; j < 3; j++) for (let y = 0; y < 52; y++) {
    const u = y / 52, breaks = .54 + .46 * Math.sin(11 * u + j) * Math.cos(17 * u - j);
    if (breaks < .32) continue;
    const x = Math.round(35 + j * 9 - .55 * y), w = Math.round(1 + u * (3 + j));
    g.fillStyle = "#ffdf97";
    g.globalAlpha = Math.sin(Math.PI * u) * breaks * .33; g.fillRect(x, y, w, 1);
    if (y > 34 && y % 6 < 2) {
      g.globalAlpha = .46 * breaks; g.fillRect(x - 2, y, w + 4, 1);
    }
  }
  return needles = c;
}

// In the landscape the sky over the clock face is a half-scale projection of the cloud over the plaza.
export const PLAZA_X = 44.5 * TILE, PLAZA_Y = 19.5 * TILE;
export const luminary = { morning: [381, 49], afternoon: [243, 53], night: [390, 32] } as const;
const clouds = new Map<Daypart, HTMLCanvasElement>();
function skyPlate(part: Daypart) {
  const cached = clouds.get(part); if (cached) return cached;
  const c = surface(CLOUD_W / 2, 43), g = c.getContext("2d")!;
  const night = part === "night", thick = part === "afternoon";
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const v = y - 21, angle = x / c.width * Math.PI * 2;
    const cover = coverAtRest(x * 2, PLAZA_Y + v * 5);
    const axis = 2.2 * Math.sin(angle * 2 - .9) + 1.4 * Math.cos(angle * 4);
     const upper = (thick ? 10 : night ? 5 : 7) + (thick ? 9 : 6) * (.5 + .5 * Math.sin(3 * angle + .9));
    const contour = 1 - Math.abs(v - axis) / ((v < axis ? upper : thick ? 10 : 5) * (.24 + .76 * cover));
    const opacity = Math.round(Math.min(1, Math.max(0, contour) * 3) * cover * (thick ? .94 : night ? .85 : .82) * 17) / 17;
    if (!opacity) continue;
    g.globalAlpha = opacity;
    g.fillStyle = night ? (v < axis && contour < .34 ? '#a6bac9' : v < axis ? "#7c91a5" : "#50647d") : thick ?
      (contour < .28 && v < axis ? "#ffe0af" : v < axis - 2 ? "#ecd2b2" : v < axis + 2 ? "#cbbda9" : "#a8aaaa") :
      (v < axis && contour < .34 ? '#fff0c9' : v < axis ? "#efe4c4" : "#b6c4bd");
    g.fillRect(x, y, 1, 1);
  }
  clouds.set(part, c); return c;
}
export function skyClouds(g: G, part: Daypart, t: number) {
  const plate = skyPlate(part), [sx, sy] = luminary[part];
  if (part !== 'afternoon') {
    // A thinner, slower bank at another height gives the main cloud a readable drift.
    const width = 176, height = 20;
    const far = Math.floor(wrap(67 + t * (part === 'morning' ? 5 : 3), width));
    g.save(); g.globalAlpha *= part === 'morning' ? .42 : .33;
    for (let x = far - width; x < 480; x += width) g.drawImage(plate, x, sy - 28, width, height);
    g.restore();
  }
  const offset = Math.round(wrap(sx + (cloudScroll(part, t) - PLAZA_X) / 2, plate.width));
  for (let x = offset - plate.width; x < 480; x += plate.width) g.drawImage(plate, x, sy - 21);
}
