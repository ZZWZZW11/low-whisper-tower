import type * as Phaser from "phaser";
import { TILE, type MapDef, type Point } from "./world";
import { type Daypart } from "./daylight";
import { CLOUD_H, CLOUD_W, cloudScroll, directLight, gustPhase, skies, windAt, wrap } from "./weather";
import { caster, cloudBank, drawCast, mist, pineLight, wheelSpray, type Caster } from "./weatherArt";

type G = CanvasRenderingContext2D;
const PAD = 32;
function fieldDetails(map: MapDef) {
  const river = new Path2D(), forest = new Path2D(), ripples: (Point & { seed: number })[] = [];
  const kind = (x: number, y: number) => map.ground[y * map.w + x];
  const wet = (x: number, y: number) => kind(x, y) === "river" || kind(x, y) === "shore";
  let maxX = 0;
  // These masks are built once per visit, from the actual shoreline after all roads have been laid.
  for (let y = 0; y < map.h; y++) {
    for (let x = 0; x < map.w; x++) {
      if (wet(x, y)) {
        const seed = wrap(Math.imul(x + 71, 73856093) ^ Math.imul(y + 3, 19349663), 997) / 997;
        if (kind(x, y) === "river" && seed < .39) ripples.push({ x: x * TILE + 7, y: y * TILE + 5 + Math.floor(seed * 13), seed: seed * 2.55 });
        if (x && wet(x - 1, y)) continue;
        let end = x + 1;
        while (end < map.w && wet(end, y)) end++;
        river.rect(x * TILE, y * TILE, (end - x) * TILE, TILE);
        maxX = Math.max(maxX, end * TILE);
      } else if (kind(x, y) === "forest" && ![[-2, 0], [2, 0], [0, -2], [0, 2]].every(([dx, dy]) => {
        const xx = x + dx, yy = y + dy;
        return xx < 0 || yy < 0 || xx >= map.w || yy >= map.h || kind(xx, yy) === "forest";
      })) forest.rect(x * TILE, y * TILE, TILE, TILE);
    }
  }
  return { river, forest, ripples, maxX };
}

// The three banks are broadleaf beds, not arbitrary screen positions. Two leaves per bed, no emitter or trail.
function leafSources(map: MapDef) {
  const beds = map.props.filter(p => p.kind === "flowers" || p.kind === "planter")
    .filter(p => p.kind === "flowers" || (p.x === 37 || p.x === 52));
  return beds.slice(0, 3).map(p => ({ x: (p.x + p.w / 2) * TILE, y: (p.y + .5) * TILE }));
}

// One small, overscanned weather plate UNDER all feet/doors. Its position is always in world pixels.
// Phaser's canvas renderer draws the backing canvas directly; no per-tick readback, upload or texture allocation.
export class OutdoorWeather {
  private readonly tex: Phaser.Textures.CanvasTexture;
  private readonly image: Phaser.GameObjects.Image;
  private readonly water: ReturnType<typeof fieldDetails>;
  private readonly shadows: Caster[];
  private readonly leaves: Point[];
  private readonly outfall?: Point;
  private last = NaN;
  private lastPart?: Daypart;
  private lastStill?: boolean;
  private bx = Infinity;
  private by = Infinity;
  constructor(private scene: Phaser.Scene, private map: MapDef, foam?: Point) {
    this.water = fieldDetails(map);
    this.shadows = map.props.map(caster).filter((p): p is Caster => !!p);
    this.leaves = leafSources(map);
    if (foam) this.outfall = { x: foam.x + 8, y: foam.y + 4 };
    this.tex = scene.textures.createCanvas("weather-ground", 1, 1)!;
    this.image = scene.add.image(0, 0, this.tex).setOrigin(0).setDepth(-999.5);
  }
  tick(part: Daypart, t: number, still: boolean, left: number, top: number, w: number, h: number) {
    const bw = w + PAD * 2, bh = h + PAD * 2;
    const changed = this.tex.width !== bw || this.tex.height !== bh;
    if (changed) { this.tex.setSize(bw, bh); this.image.setSizeToFrame(); }
    const uncovered = left < this.bx || top < this.by || left + w > this.bx + bw || top + h > this.by + bh;
    if (!changed && !uncovered && this.last === t && this.lastPart === part && this.lastStill === still) return;
    this.last = t; this.lastPart = part; this.lastStill = still;
    const x0 = this.bx = left - PAD, y0 = this.by = top - PAD, x1 = x0 + bw, y1 = y0 + bh;
    const g = this.tex.context;
    g.clearRect(0, 0, bw, bh);
    g.save(); g.translate(-x0, -y0);
    // At night there is no cloud wash: the lamp pools in the terrain stay lit.
    if (part !== "night") {
      for (const p of this.shadows) {
        const reach = p.w + p.h;
        if (p.x + reach < x0 || p.x - reach > x1 || p.foot + p.h < y0 || p.foot > y1) continue;
        drawCast(g, part, p, directLight(part, t, p.x, p.foot));
      }
      const bank = cloudBank();
      const firstX = x0 - wrap(x0 - cloudScroll(part, t), CLOUD_W), firstY = y0 - wrap(y0, CLOUD_H);
      g.globalAlpha = skies[part].shade;
      for (let y = firstY; y < y1; y += CLOUD_H) for (let x = firstX; x < x1; x += CLOUD_W) g.drawImage(bank, x, y);
      g.globalAlpha = 1;
    }
    if (part === "morning") {
      for (const p of this.shadows) {
        if (p.kind !== "pine" || p.x < x0 - 64 || p.x > x1 + 64 || p.foot < y0 - 28 || p.foot > y1 + 72) continue;
        g.globalAlpha = directLight(part, t, p.x, p.foot) * (.57 + .43 * windAt(part, t, p.x, p.foot));
        g.drawImage(pineLight(), Math.round(p.x - p.w * .42), Math.round(p.foot - p.h * .64));
      }
    }
    if (x0 < this.water.maxX) {
      g.save(); g.clip(this.water.river);
      this.reflections(g, part, t, x0, y0, x1, y1);
      if (part !== "afternoon") this.fog(g, part, t, x0, y0, x1, y1, false);
      if (this.outfall) {
        const { x, y } = this.outfall, curl = wheelSpray(part);
        for (let i = 0; i < 2; i++) {
          const u = wrap(t * .17 + i * .5, 1);
          g.globalAlpha = Math.sin(Math.PI * u) * (part === "night" ? .44 : .72);
          g.drawImage(curl, Math.round(x - 20 + 14 * u), Math.round(y - 8 - 4 * Math.sin(Math.PI * u)),
            Math.round(curl.width * (.7 + .4 * u)), curl.height);
        }
      }
      g.restore();
    }
    if (part === "night") {
      g.save(); g.clip(this.water.forest); this.fog(g, part, t, x0, y0, x1, y1, true); g.restore();
    }
    if (part === "afternoon" && !still) this.rollingLeaves(g, t);
    g.restore();
    this.image.setPosition(x0, y0);
  }
  private reflections(g: G, part: Daypart, t: number, x0: number, y0: number, x1: number, y1: number) {
    const night = part === "night";
    for (const { x, y, seed } of this.water.ripples) {
      if (x < x0 - 10 || x > x1 + 10 || y < y0 - 5 || y > y1 + 5) continue;
      const wind = windAt(part, t, x, y), light = directLight(part, t, x, y);
      const wave = .5 + .5 * Math.sin(t * (night ? 1.15 : 2.1) + seed * 14 + y * .045);
      // Moonlight makes a short, broken ribbon down the inlet, not a sea of blinking pixels.
      const lane = night ? Math.max(.08, 1 - Math.abs(x - (70 + 20 * Math.sin(y / 67))) / 98) : 1;
      g.globalAlpha = (night ? .48 : .72) * lane * light * (.24 + .76 * wave);
      g.fillStyle = night ? "#c9dee4" : part === "morning" ? "#f2efd0" : "#ffe0a6";
      const len = Math.round(2 + 6 * wave + 3 * wind), xx = Math.round(x + 2 * Math.sin(t * .8 + seed * 9));
      g.fillRect(xx - (len >> 1), y, len, 1);
      if (wave > .62) g.fillRect(xx - 3, y + 2, 2 + Math.round(wave * 2), 1);
    }
    g.globalAlpha = 1;
  }
  private fog(g: G, part: Daypart, t: number, x0: number, y0: number, x1: number, y1: number, woodland: boolean) {
    for (let strand = 0; strand < (woodland ? 1 : 2); strand++) {
      const plate = mist(part, strand), stride = woodland ? 174 : 151, rows = woodland ? 35 : 43;
      for (let row = Math.floor((y0 - plate.height) / rows) - 1; row <= Math.ceil(y1 / rows); row++) {
        const offset = wrap(row * 53 + t * (strand ? 3 : 5) + strand * 69, stride);
        const yy = Math.round(row * rows + (strand ? 19 : 3) + 2 * Math.sin(row * 1.4 + t * .18));
        g.globalAlpha = woodland ? .30 : part === "night" ? .39 : strand ? .40 : .58;
        for (let x = Math.floor((x0 - offset - plate.width) / stride) * stride + offset; x < x1; x += stride)
          g.drawImage(plate, Math.round(x), yy);
      }
    }
    g.globalAlpha = 1;
  }
  private rollingLeaves(g: G, t: number) {
    for (const [i, bed] of this.leaves.entries()) for (let j = 0; j < 2; j++) {
      const u = (gustPhase("afternoon", t, bed.x, bed.y) - .26 - .075 * j) / .47;
      if (u <= 0 || u >= 1) continue;
      const curl = Math.sin(u * 15 + i + j), wind = windAt("afternoon", t, bed.x, bed.y);
      const x = Math.round(bed.x + 5 * j + u * (62 + 14 * wind) + 3 * curl);
      const y = Math.round(bed.y + 10 + u * (12 + i) - Math.sin(Math.PI * u) * (5 + 4 * curl));
      const cell = this.map.ground[Math.floor(y / TILE) * this.map.w + Math.floor(x / TILE)];
      if (cell !== "grass" && cell !== "square" && cell !== "road") continue;
      g.globalAlpha = Math.min(1, 9 * u, 9 * (1 - u));
      g.fillStyle = "#926b43"; g.fillRect(x, y, curl > .25 ? 4 : 2, 2);
      g.fillStyle = "#e5b879"; g.fillRect(x + 1, y, 2, 1); g.fillRect(x + 3, y - 1, 1, 1);
    }
    g.globalAlpha = 1;
  }
  destroy() { this.image.destroy(); this.scene.textures.remove(this.tex.key); }
}
