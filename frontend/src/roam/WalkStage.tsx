import { useLayoutEffect, useRef } from "react";
import * as Phaser from "phaser";
import { Scenery } from "./Scenery";
import { figure } from "./walkerArt";
import { layers, wheelFrame } from "./paint";
import {
  TILE,
  maps,
  names,
  advance,
  dirs,
  pass,
  path,
  type Face,
  type Save,
  type Point,
} from "./world";

type Props = {
  initial: Save;
  locked: boolean;
  reduced: boolean;
  ready: () => void;
  save: (s: Save) => void;
  home: () => void;
};
const keys: Record<string, Face> = {
  KeyW: "up",
  ArrowUp: "up",
  KeyS: "down",
  ArrowDown: "down",
  KeyA: "left",
  ArrowLeft: "left",
  KeyD: "right",
  ArrowRight: "right",
};
const STEP = 112,
  mid = (a: number) => (a + 0.5) * TILE;
export default function WalkStage(props: Props) {
  const host = useRef<HTMLDivElement>(null),
    ref = useRef(props);
  ref.current = props;
  useLayoutEffect(() => {
    const el = host.current!;
    let s = { ...ref.current.initial },
      live = true,
      scene: Walk | undefined;
    let held: string[] = [],
      blocked = new Set<string>(),
      queue: Face[] = [],
      leg: { from: Point; to: Point; face: Face; t: number } | null = null;
    const clear = () => {
      held = [];
      blocked.clear();
      queue = [];
      leg = null;
    };
    const persist = () => {
      ref.current.save({ ...s });
      Object.assign(el.dataset, {
        place: s.place,
        x: String(s.x),
        y: String(s.y),
        face: s.face,
      });
    };
    const down = (e: KeyboardEvent) => {
      if (ref.current.locked || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === "Escape") {
        if (!e.repeat) {
          clear();
          ref.current.home();
        }
        return;
      }
      if (!keys[e.code]) return;
      e.preventDefault();
      if (e.repeat || blocked.has(e.code)) return;
      held = held.filter((k) => k !== e.code);
      held.push(e.code);
      queue = [keys[e.code]];
    };
    const up = (e: KeyboardEvent) => {
      held = held.filter((k) => k !== e.code);
      blocked.delete(e.code);
    };
    const visibility = () => {
      if (document.hidden) clear();
    };
    const click = (e: PointerEvent) => {
      if (!scene || ref.current.locked || e.button !== 0) return;
      const b = el.getBoundingClientRect();
      const tx = Math.floor(
          (scene.ox + ((e.clientX - b.left) * scene.vw) / b.width) / TILE,
        ),
        ty = Math.floor(
          (scene.oy + ((e.clientY - b.top) * scene.vh) / b.height) / TILE,
        );
      held = [];
      queue = path(maps[s.place], leg?.to ?? s, { x: tx, y: ty });
    };
    class Walk extends Phaser.Scene {
      hero!: Phaser.GameObjects.Image;
      shadow!: Phaser.GameObjects.Ellipse;
      wheel?: Phaser.GameObjects.Image;
      scenery?: Scenery;
      objs: Phaser.GameObjects.GameObject[] = [];
      ox = 0;
      oy = 0;
      vw = 1;
      vh = 1;
      create() {
        if (!live) return;
        scene = this;
        for (const f of Object.keys(dirs) as Face[])
          for (const step of [-1, 0, 1])
            this.textures.addCanvas(`walker-${f}${step}`, figure(f, step));
        for (let n = 0; n < 8; n++)
          this.textures.addCanvas(`wheel${n}`, wheelFrame(n));
        this.map();
        this.frame(0);
        el.dataset.ready = "true";
        persist();
        ref.current.ready();
      }
      map() {
        this.scenery?.destroy();
        for (const o of this.objs) o.destroy();
        this.objs = [];
        this.wheel = undefined;
        const m = maps[s.place],
          prefix = `walk-${m.id}`;
        if (!this.textures.exists(prefix)) {
          const { base, plates } = layers(s.place);
          this.textures.addCanvas(prefix, base);
          plates.forEach((v, i) =>
            this.textures.addCanvas(prefix + i, v.image),
          );
        }
        this.objs.push(
          this.add.image(0, 0, prefix).setOrigin(0).setDepth(-1000),
        );
        m.props.forEach((p, i) => {
          this.objs.push(
            this.add
              .image(p.x * TILE - 12, p.y * TILE - 32, prefix + i)
              .setOrigin(0)
              .setDepth((p.y + p.h) * TILE - 2),
          );
          if ((m.id === "town" && p.kind === "mill") || p.kind === "wheel") {
            let x =
                p.kind === "mill" ? p.x * TILE + 7 : (p.x + p.w * 0.5) * TILE,
              y =
                p.kind === "mill"
                  ? (p.y + p.h) * TILE - 23
                  : (p.y + p.h * 0.55) * TILE;
            this.wheel = this.add
              .image(x, y, "wheel0")
              .setDepth((p.y + p.h) * TILE - 1);
            this.objs.push(this.wheel);
          }
        });
        this.scenery = new Scenery(this, m);
        this.shadow = this.add.ellipse(0, 0, 13, 4, 0x3d453c, 0.4);
        this.hero = this.add.image(0, 0, `walker-${s.face}0`).setOrigin(0.5, 1);
        this.objs.push(this.shadow, this.hero);
        this.resize();
        this.position(mid(s.x), mid(s.y), 0, true, 0);
        el.setAttribute("aria-label", `${names[s.place]}，可步行地图`);
      }
      resize() {
        if (!live) return;
        const m = maps[s.place],
          w = Math.max(1, el.clientWidth),
          h = Math.max(1, el.clientHeight);
        const scale = Math.max(
          w / (m.w * TILE),
          h / (m.h * TILE),
          Math.min(w / 500, h / 285),
        );
        this.vw = Math.min(m.w * TILE, Math.max(1, Math.round(w / scale)));
        this.vh = Math.min(m.h * TILE, Math.max(1, Math.round(h / scale)));
        this.scale.resize(this.vw, this.vh);
        this.cameras.main.setViewport(0, 0, this.vw, this.vh);
        if (this.hero) this.position(mid(s.x), mid(s.y), 0, true, 0);
      }
      position(
        x: number,
        y: number,
        stride: number,
        snap: boolean,
        dt: number,
      ) {
        const m = maps[s.place],
          cam = this.cameras.main,
          clamp = (v: number, max: number) => Math.max(0, Math.min(v, max));
        const f = snap || ref.current.reduced ? 1 : 1 - Math.exp(-dt / 58);
        this.ox = clamp(
          this.ox + (x - this.vw / 2 - this.ox) * f,
          m.w * TILE - this.vw,
        );
        this.oy = clamp(
          this.oy +
            (y - this.vh * (m.id === "town" ? 0.7 : 0.55) - this.oy) * f,
          m.h * TILE - this.vh,
        );
        cam.setScroll(Math.round(this.ox), Math.round(this.oy));
        this.hero
          .setTexture(`walker-${s.face}${stride}`)
          .setPosition(Math.round(x), Math.round(y))
          .setDepth(y + 0.2);
        this.shadow.setPosition(x, y - 1).setDepth(y - 0.2);
        Object.assign(el.dataset, {
          cameraX: String(Math.round(this.ox)),
          cameraY: String(Math.round(this.oy)),
          viewW: String(this.vw),
          viewH: String(this.vh),
        });
      }
      frame(dt: number) {
        if (!this.hero || !live) return;
        let x = mid(s.x),
          y = mid(s.y),
          stride = 0;
        if (!ref.current.locked) {
          if (!leg) {
            const f = held.length ? keys[held[held.length - 1]] : queue.shift();
            if (f) {
              if (held.length) queue = [];
              if (s.face !== f) {
                s = { ...s, face: f };
                persist();
              }
              const to = { x: s.x + dirs[f].x, y: s.y + dirs[f].y };
              if (pass(maps[s.place], to.x, to.y))
                leg = { from: { x: s.x, y: s.y }, to, face: f, t: 0 };
              else queue = [];
            }
          }
          if (leg) {
            leg.t += Math.min(dt, 65);
            const a = Math.min(1, leg.t / STEP);
            x = mid(leg.from.x + (leg.to.x - leg.from.x) * a);
            y = mid(leg.from.y + (leg.to.y - leg.from.y) * a);
            stride = ref.current.reduced
              ? 0
              : [1, 0, -1, 0][Math.floor(this.time.now / 150) % 4];
            if (a >= 1) {
              const old = s.place;
              s = advance(s, leg.face);
              if (s.place === old && !ref.current.reduced)
                this.scenery?.step(leg.from, leg.to, leg.face);
              leg = null;
              persist();
              if (old !== s.place) {
                for (const k of held) blocked.add(k);
                held = [];
                queue = [];
                this.map();
                return;
              }
            }
          }
        }
        this.position(x, y, stride, false, dt);
        const wheel =
          this.scenery?.tick(
            dt,
            ref.current.reduced,
            s,
            this.ox,
            this.oy,
            this.vw,
            this.vh,
          ) ?? 0;
        if (this.wheel) this.wheel.setTexture(`wheel${wheel}`);
      }
      update(_t: number, dt: number) {
        this.frame(dt);
      }
    }
    const game = new Phaser.Game({
      type: Phaser.CANVAS,
      width: 432,
      height: 255,
      parent: el,
      scale: { mode: Phaser.Scale.NONE },
      pixelArt: true,
      roundPixels: true,
      antialias: false,
      backgroundColor: "#879782",
      audio: { noAudio: true },
      banner: false,
      scene: Walk,
    });
    const ro = new ResizeObserver(() => scene?.resize());
    ro.observe(el);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    document.addEventListener("visibilitychange", visibility);
    el.addEventListener("pointerdown", click);
    return () => {
      live = false;
      clear();
      ro.disconnect();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", visibility);
      el.removeEventListener("pointerdown", click);
      scene?.scenery?.destroy();
      game.destroy(true);
    };
  }, []);
  return (
    <main className="walk-screen">
      <div
        role="img"
        aria-label="寂钟镇，可步行地图"
        ref={host}
        className="walk-surface"
      />
      <span
        className="walk-hint"
        key={String(props.locked)}
        hidden={props.locked}
      >
        方向键 / WASD 移动　·　点击地面寻路　·　Esc 返回
      </span>
    </main>
  );
}
