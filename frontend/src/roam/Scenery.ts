import type * as Phaser from "phaser";
import {
  anchors,
  flocks,
  footfall,
  pose,
  updateFlock,
  type Motif,
  type Anchor,
  type Track,
} from "./ambientModel";
import { filmstrip } from "./ambientArt";
import { type MapDef, type Face, type Point } from "./world";

type Sprite = Phaser.GameObjects.Image;
const prefix = "breeze-";
// This object is owned by ONE map visit. Only the small shared filmstrips live in the texture cache.
export class Scenery {
  private readonly images: Sprite[] = [];
  private readonly set: { a: Anchor; image: Sprite }[];
  private readonly birds: {
    home: ReturnType<typeof flocks>[number];
    images: Sprite[];
  }[];
  private readonly tracks: { image: Sprite; mark?: Track }[];
  private time = 0;
  private next = 0;
  private steps = 0;
  private slot = 0;
  private wasStill?: boolean;
  constructor(
    private scene: Phaser.Scene,
    private map: MapDef,
  ) {
    this.set = anchors(map).map((a) => ({
      a,
      image: this.sprite(a.kind, a.x, a.y, a.depth),
    }));
    this.birds = flocks(map.id).map((home) => ({
      home,
      images: Array.from({ length: home.count }, () =>
        this.sprite("bird", 0, 0, 0),
      ),
    }));
    this.tracks = Array.from({ length: 4 }, () => ({
      image: this.sprite("dust", 0, 0, -997).setVisible(false),
    }));
    for (const k of ["flight", "bent"] as const) this.texture(k);
  }
  private texture(k: Motif) {
    const key = prefix + k,
      textures = this.scene.textures;
    if (!textures.exists(key)) {
      const { w, h, sheet } = filmstrip(k),
        tex = textures.addCanvas(key, sheet)!;
      for (let i = 0; i < 8; i++) tex.add(i, 0, i * w, 0, w, h);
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
    if (mark) {
      const s = this.tracks[this.slot++ % this.tracks.length];
      s.mark = mark;
      s.image
        .setTexture(prefix + mark.kind, 0)
        .setPosition(mark.x, mark.y)
        .setVisible(true);
    }
  }
  tick(
    dt: number,
    still: boolean,
    p: Point,
    left: number,
    top: number,
    w: number,
    h: number,
  ) {
    if (document.hidden) return still ? 0 : Math.floor(this.time / 0.185) % 8;
    if (still !== this.wasStill) {
      this.next = 0;
      this.time = 0;
      this.wasStill = still;
      for (const s of this.tracks) {
        s.mark = undefined;
        s.image.setVisible(false);
      }
      for (const { home } of this.birds) {
        home.started = -Infinity;
        home.near = false;
      }
    }
    if (!still) this.time += Math.min(dt, 65) / 1000;
    const wheel = still ? 0 : Math.floor(this.time / 0.185) % 8;
    if (this.time < this.next) return wheel;
    this.next = this.time + 0.125;
    // In static mode retain the full still scene, including offscreen scenery while the camera moves.
    const visible = (x: number, y: number) =>
      still ||
      (x + 52 >= left &&
        y + 40 >= top &&
        x <= left + w + 16 &&
        y <= top + h + 16);
    for (const { a, image } of this.set) {
      const on = visible(a.x, a.y);
      if (image.visible !== on) image.setVisible(on);
      if (!on) continue;
      const t = this.time,
        f = pose(a, t, still);
      image.setFrame(f);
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
        const on = (!fly || age < 1.5) && visible(x0, y0);
        bird.setVisible(on);
        if (!on) return;
        const x = fly ? x0 + age * home.dx * 30 : x0,
          y = fly ? y0 + age * home.dy * 19 - age * 26 : y0;
        bird
          .setTexture(
            prefix + (fly ? "flight" : "bird"),
            still ? 3 : Math.floor(this.time * (fly ? 7 : 2) + i * 2) % 8,
          )
          .setFlipX(fly ? home.dx < 0 : i === 1)
          .setPosition(Math.round(x), Math.round(y))
          .setDepth(y + 8);
      });
    }
    for (const s of this.tracks) {
      if (!s.mark) continue;
      const f = Math.floor((this.time - s.mark.time) * 16);
      if (f >= 8) {
        s.mark = undefined;
        s.image.setVisible(false);
      } else s.image.setFrame(f);
    }
    return wheel;
  }
  destroy() {
    for (const image of this.images) image.destroy();
    this.images.length = 0;
  }
}
