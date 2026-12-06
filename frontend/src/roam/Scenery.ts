import type * as Phaser from "phaser";
import {
  anchors,
  flocks,
  footfall,
  pose,
  updateFlock,
  type Motif,
  type Anchor,
} from "./ambientModel";
import { filmstrip } from "./ambientArt";
import { TILE, type MapDef, type Face, type Point } from "./world";

import { BEAM_PAD, type Daypart, type WindowLight } from "./daylight";
import { directLight, windAt } from "./weather";

type Sprite = Phaser.GameObjects.Image;
const prefix = "breeze-";
// This object is owned by ONE map visit. Only the small shared filmstrips live in the texture cache.
export class Scenery {
  private readonly images: Sprite[] = [];
  private readonly set: { a: Anchor; image: Sprite; window?: WindowLight }[];
  private readonly birds: {
    home: ReturnType<typeof flocks>[number];
    images: Sprite[];
  }[];
  private readonly groundAccent: Sprite;
  readonly wheelFoam?: Anchor;
  private accentKind: "dust" | "bent" = "dust";
  private accentAge = Infinity;
  private time = 0;
  private lastWeather = NaN;
  private steps = 0;
  private wasStill?: boolean;
  constructor(
    private scene: Phaser.Scene,
    private map: MapDef,
    private part: Daypart,
    windows: WindowLight[],
  ) {
    this.set = anchors(map).map((a) => {
      const image = this.sprite(a.kind, a.x, a.y, a.depth);
      if (a.kind === "sun" || a.kind === "barsLight" || a.kind === "glow") {
        // The sheet can extend beyond the last window. Stop its spill at the interior wall.
        const left = Math.max(0, TILE - a.x), right = Math.min(image.width, (map.w - 1) * TILE - a.x);
        image.setCrop(left, 0, right - left, image.height);
      }
      const window = a.kind === "sun" || a.kind === "barsLight" ? windows.find(w => w.x === a.x + BEAM_PAD) : undefined;
      return { a, image, window };
    });
    this.wheelFoam = this.set.find(({ a }) => a.kind === "foam")?.a;
    this.birds = flocks(map.id).map((home) => ({
      home,
      images: Array.from({ length: home.count }, () =>
        this.sprite("bird", 0, 0, 0),
      ),
    }));
    this.groundAccent = this.sprite("dust", 0, 0, -997).setVisible(false);
  }
  relight(part: Daypart) {
    this.part = part;
    this.lastWeather = NaN; // Redraw even when the reduced-motion clock is parked.
    for (const { a, image } of this.set) image.setTexture(this.texture(a.kind), 0);
    this.groundAccent.setTexture(this.texture(this.accentKind), 0);
  }
  private texture(k: Motif) {
    const key = prefix + k + (this.part === "morning" ? "" : `-${this.part}`),
      textures = this.scene.textures;
    if (!textures.exists(key)) {
      const { w, h, sheet, count } = filmstrip(k, this.part),
        tex = textures.addCanvas(key, sheet)!;
      for (let i = 0; i < count; i++) tex.add(i, 0, i * w, 0, w, h);
    }
    return key;
  }
  private sprite(k: Motif, x: number, y: number, depth: number) {
    const image = this.scene.add
      .image(x, y, this.texture(k), 0)
      .setOrigin(0)
      .setDepth(depth);
    this.images.push(image);
    return image;
  }
  step(from: Point, to: Point, face: Face) {
    const mark = footfall(this.map, from, to, face, ++this.steps, this.time);
    this.accentAge = mark ? 0 : Infinity;
    this.groundAccent.setVisible(!!mark);
    if (mark) {
      this.accentKind = mark.kind;
      this.groundAccent
        .setTexture(this.texture(mark.kind), 0)
        .setPosition(mark.x, mark.y);
    }
  }
  tick(
    dt: number,
    weatherTime: number,
    still: boolean,
    p: Point,
    left: number,
    top: number,
    w: number,
    h: number,
  ) {
    if (document.hidden) return still ? 0 : Math.floor(this.time / 0.185) % 8;
    if (still !== this.wasStill) {
      this.lastWeather = NaN;
      this.time = 0;
      this.wasStill = still;
      this.accentAge = Infinity;
      this.groundAccent.setVisible(false);
      for (const { home } of this.birds) {
        home.started = -Infinity;
        home.near = false;
      }
    }
    if (!still) this.time += Math.min(dt, 65) / 1000;
    const wheel = still ? 0 : Math.floor(this.time / 0.185) % 8;
    // Expire the single contact accent independently of the slower scenery clock.
    if (this.groundAccent.visible) {
      const frame = Math.floor(this.accentAge / 12);
      if (frame >= 8) this.groundAccent.setVisible(false);
      else this.groundAccent.setFrame(frame);
      this.accentAge += dt;
    }
    if (weatherTime === this.lastWeather) return wheel;
    this.lastWeather = weatherTime;
    // In static mode retain the full still scene, including offscreen scenery while the camera moves.
    const visible = (x: number, y: number) =>
      still ||
      (x + 90 >= left &&
        y + 56 >= top &&
        x <= left + w + 16 &&
        y <= top + h + 16);
    for (const { a, image, window } of this.set) {
      const on = visible(a.x, a.y) && !(this.part === "night" && a.kind === "butterfly");
      if (image.visible !== on) image.setVisible(on);
      if (!on) continue;
      const outdoors = this.map.id === "town", t = outdoors ? weatherTime : this.time;
      const wind = outdoors ? windAt(this.part, t, a.x, a.y) : undefined;
      const f = pose(a, t, still, wind);
      if (Number(image.frame.name) !== f) image.setFrame(f);
      if (window) image.setAlpha(window.light);
      else if (outdoors && (a.kind === "current" || a.kind === "foam")) {
        image.setAlpha((.48 + .52 * directLight(this.part, t, a.x, a.y)) * (this.part === "night" ? .58 : 1));
      }
      if (a.kind === "butterfly") {
        const phase = (t + a.seed * 7) % 5,
          travel = still || phase >= 3 ? 0 : Math.sin((Math.PI * phase) / 3);
        image.setPosition(
          a.x + Math.round(8 * travel * Math.sin(phase * 2.4)),
          a.y - Math.round(7 * travel),
        );
      }
    }
    for (const { home, images } of this.birds) {
      if (!still) updateFlock(home, this.time, p);
      const t = this.time - home.started,
        airborne = Number.isFinite(home.started);
      images.forEach((bird, i) => {
        const age = Math.max(0, t - 0.08 * i),
          fly = airborne && !still,
          x0 = home.x * 16 + 3 + i * 6,
          y0 = home.y * 16 + 6 + (i % 2) * 3;
        const on = this.part !== "night" && (!fly || age < 1.5) && visible(x0, y0);
        bird.setVisible(on);
        if (!on) return;
        const x = fly ? x0 + age * home.dx * 30 : x0,
          y = fly ? y0 + age * home.dy * 19 - age * 26 : y0;
        bird
          .setTexture(
            this.texture(fly ? "flight" : "bird"),
            still ? 3 : Math.floor(this.time * (fly ? 7 : 2) + i * 2) % 8,
          )
          .setFlipX(fly ? home.dx < 0 : i === 1)
          .setPosition(Math.round(x), Math.round(y))
          .setDepth(y + 8);
      });
    }
    return wheel;
  }
  destroy() {
    for (const image of this.images) image.destroy();
    this.images.length = 0;
  }
}
