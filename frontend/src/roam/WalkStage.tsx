import { useLayoutEffect, useRef } from "react";
import { playEntryMist } from '../ui/ScreenMist';
import * as Phaser from "phaser";
import { EchoMarks, nearest, type MapUi } from "../echo/marks";
import { nearTargets, approachField } from './fieldTargets';

import { directLight, type WeatherClock } from "./weather";
import { OutdoorWeather } from "./OutdoorWeather";
import { Scenery } from "./Scenery";
import { touches, nearTouch, type Touch } from './townTouches';
import { paintTouch } from './touchArt';
import { actorTexture } from "./actorArt";
import type { FigurePose } from "./walkerArt";
import { ActorSeating, SeatClaims, adjacentSeat, routeToSeat, seatAt, type Seat } from "./seating";
import { dial, handMount, STOPPED_MINUTE, type RoamClock } from "./roamClock";
import { actorLight, lampsOf, sampleWindows, windowLights, type Daypart, type Lamp, type WindowLight } from "./daylight";
import { layers, paintHands, wheelFrame } from "./paint";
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
  weather: WeatherClock;
  initial: Save;
  part: Daypart;
  locked: boolean;
  reduced: boolean;
  ready: () => void;
  save: (s: Save) => void;
  home: () => void;
  clock?: RoamClock;
  deflection?: number;
  ui?: MapUi;
  allowStep?: (p: Save) => boolean;
  onBoundary?: () => void;
  step?: (face: Face) => void;
  onVisitor?: (state: {place:Save["place"];x:number;y:number;seated:boolean}) => void;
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
  const hint = useRef<HTMLSpanElement>(null);
  const touchButton = useRef<HTMLButtonElement>(null);
  const cycleButton = useRef<HTMLButtonElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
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
    const claims = new SeatClaims(), seating = new ActorSeating("player", claims);
    let afterRise: (() => void) | undefined;
    const clear = () => {
      afterRise = undefined;
      seating.cancelApproach();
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
    const available = (seat: Seat) => claims.available(seat, seating.actor);
    let lastVisitor = "";
    let spots: Touch[] = [];
    let preferred = '';
    const candidates = () => nearTargets(s,ref.current.ui?.actors ?? []);
    const active = () => {
      const ui=ref.current.ui;
      if (!ui || ref.current.locked || seating.onSeat || (ui.dock && leg)) return;
      if (!ui.dock) return nearest(ui,s);
      const items=candidates();
      return items.find(a=>a.id===preferred) ?? items[0];
    };
    const cycle = () => {
      const items=candidates();
      if (!ref.current.locked && items.length>1) preferred=items[(items.findIndex(a=>a.id===active()?.id)+1)%items.length].id;
    };
    let playing: { spot: Touch; elapsed: number } | undefined;
    const currentTouch = () => {
      const ui = ref.current.ui;
      if (ref.current.locked || leg || seating.onSeat || (ui && nearest(ui, s))) return;
      return nearTouch(spots, s);
    };
    const interact = () => {
      const spot = currentTouch();
      if (!spot || !scene?.touchLayer) return false;
      clear();
      if (spot !== playing?.spot) playing = { spot, elapsed: 0 };
      scene.touchLayer.setDepth((spot.y + spot.h) * TILE - 1);
      return true;
    };
    const sit = (seat: Seat) => {
      const route = routeToSeat(maps[s.place], leg?.to ?? s, seat);
      if (route && seating.approach(route)) queue = route.steps;
    };
    // Keep the last instruction only. A released key still counts as a one-cell tap.
    const command = (run: () => void) => {
      seating.cancelApproach(); queue = [];
      if (seating.onSeat) { afterRise = run; seating.rise(); } else run();
    };
    const down = (e: KeyboardEvent) => {
      if (ref.current.locked || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if(e.target instanceof Element && e.target.closest('textarea,input:not([type="radio"]),[contenteditable="true"],dialog,.echo-modal')) return;
      if (e.code === "Escape") {
        if (!e.repeat) {
          clear();
          ref.current.home();
        }
        return;
      }
      // The time picker is a sibling overlay. Its keyboard controls never issue walk commands.
      if (e.target instanceof Element && e.target.closest(".light-dial")) {
        if (e.code.startsWith("Arrow") || !keys[e.code]) return;
        el.focus({ preventScroll: true }); // WASD hands keyboard focus straight back to the map.
      }
      if (e.code === "KeyE") {
        if (e.repeat) return;
        const ui = ref.current.ui;
        if (seating.onSeat) { e.preventDefault(); held = []; queue = []; afterRise = undefined; seating.rise(); return; }
        const target = active();
        if (target && ui) { e.preventDefault(); clear(); ui.action(target.id); return; }
        if (interact()) { e.preventDefault(); return; }
        const seat = adjacentSeat(maps[s.place], leg?.to ?? s, available);
        if (seat) { e.preventDefault(); held = []; command(() => sit(seat)); }
        return;
      }
      if (ref.current.ui?.dock && e.code==='KeyQ' && !e.repeat) { cycle(); return; }
      if (!keys[e.code]) return;
      e.preventDefault();
      if (e.repeat || blocked.has(e.code)) return;
      held = held.filter((k) => k !== e.code);
      held.push(e.code);
      command(() => { queue = [keys[e.code]]; });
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
      el.focus({ preventScroll: true });
      const b = el.getBoundingClientRect();
      const x = scene.ox + (e.clientX - b.left) * scene.vw / b.width,
        y = scene.oy + (e.clientY - b.top) * scene.vh / b.height;
      const m = maps[s.place], seat = seatAt(m, x, y);
      held = [];
      if (seat && seat.id === seating.seat?.id && seating.onSeat) return;
      command(() => {
        const ui=ref.current.ui;
        if(ui?.dock) {
          const cell={x:Math.floor(x/TILE),y:Math.floor(y/TILE)};
          const target=ui.actors?.find(a=>a.hit && cell.x>=a.hit.x && cell.x<a.hit.x+a.hit.w && cell.y>=a.hit.y && cell.y<a.hit.y+a.hit.h);
          if(target) {preferred=target.id; queue=approachField({...s,...leg?.to},target) ?? []; return;}
          if(seat) {queue=routeToSeat(m,leg?.to ?? s,seat)?.steps ?? []; return;}
          const spot=spots.find(p=>cell.x>=p.x && cell.x<p.x+p.w && cell.y>=p.y && cell.y<p.y+p.h);
          if(spot) {
            const routes=[];
            for(let cy=spot.y-1;cy<=spot.y+spot.h;cy++) for(let cx=spot.x-1;cx<=spot.x+spot.w;cx++) {
              if(!nearTouch([spot],{x:cx,y:cy})) continue;
              const route=path(m,leg?.to ?? s,{x:cx,y:cy});
              if(route.length || (cx===s.x && cy===s.y)) routes.push(route);
            }
            queue=routes.sort((a,b)=>a.length-b.length)[0] ?? []; return;
          }
        }
        if (seat) sit(seat);
        else queue = path(m, leg?.to ?? s, { x: Math.floor(x / TILE), y: Math.floor(y / TILE) });
      });
    };
    class Walk extends Phaser.Scene {
      marks?: EchoMarks;
      wasLocked=false;
      hero!: Phaser.GameObjects.Image;
      ground!: Phaser.GameObjects.Image;
      faceTexture?: Phaser.Textures.CanvasTexture;
      minute = -1;
      lastDeflection?: number;
      hasDial = false;
      propsArt: Phaser.GameObjects.Image[] = [];
      part: Daypart = ref.current.part;
      lamps: Lamp[] = [];
      windows: WindowLight[] = [];
      weatherTime = NaN;
      atmosphere?: OutdoorWeather;
      wheel?: Phaser.GameObjects.Image;
      scenery?: Scenery;
      touchLayer?: Phaser.GameObjects.Graphics;
      objs: Phaser.GameObjects.GameObject[] = [];
      ox = 0;
      oy = 0;
      vw = 1;
      vh = 1;
      create() {
        if (!live) return;
        scene = this;
        if (ref.current.ui) this.marks = new EchoMarks(this, overlay.current!, () => ref.current.ui!);
        this.map();
        this.frame(0);
        el.dataset.ready = "true";
        persist();
        ref.current.ready();
      }
      heroKey(face: Face, stride: number, level: number, pose: FigurePose = "stand") {
        return actorTexture(this, "traveller", face, stride, pose, this.part, level);
      }
      updateClock() {
        if (!this.hasDial || !this.faceTexture) return;
        const minute = ref.current.clock?.minute() ?? STOPPED_MINUTE;
        const deflection = ref.current.deflection;
        if (minute === this.minute && deflection === this.lastDeflection) return;
        this.minute = minute;
        this.lastDeflection = deflection;
        paintHands(this.faceTexture.context, this.part, minute, deflection);
        this.faceTexture.refresh();
      }
      wheelKey(frame: number) {
        const key = `wheel-${this.part}-${frame}`;
        if (!this.textures.exists(key)) this.textures.addCanvas(key, wheelFrame(frame, this.part));
        return key;
      }
      mapTextures() {
        const prefix = `walk-${s.place}-${this.part}`;
        if (!this.textures.exists(prefix)) {
          const { base, plates } = layers(s.place, this.part, this.lamps);
          this.textures.addCanvas(prefix, base);
          plates.forEach((p, i) => this.textures.addCanvas(`${prefix}-${i}`, p.image));
        }
        return prefix;
      }
      relight(part: Daypart) {
        this.part = part;
        this.minute = -1;
        this.weatherTime = NaN;
        const prefix = this.mapTextures();
        this.ground.setTexture(prefix);
        this.propsArt.forEach((image, i) => image.setTexture(`${prefix}-${i}`));
        this.scenery?.relight(part);
        el.dataset.daypart = part;
      }
      map() {
        seating.reset(); afterRise = undefined; this.hasDial = false; this.minute = -1;
        this.scenery?.destroy();
        this.atmosphere?.destroy();
        this.marks?.clear();
        for (const o of this.objs) o.destroy();
        this.objs = [];
        this.wheel = undefined;
        const m = maps[s.place];
        spots = touches(m);
        playing = undefined;
        this.touchLayer = this.add.graphics();
        this.objs.push(this.touchLayer);
        this.part = ref.current.part;
        this.lamps = lampsOf(m);
        this.windows = windowLights(m);
        this.weatherTime = NaN;
        const prefix = this.mapTextures();
        this.ground = this.add.image(0, 0, prefix).setOrigin(0).setDepth(-1000);
        this.objs.push(this.ground);
        this.propsArt = [];
        m.props.filter(p => p.kind !== "pine").forEach((p, i) => {
          const art = this.add.image(p.x * TILE - 12, p.y * TILE - 32, `${prefix}-${i}`)
            .setOrigin(0).setDepth((p.y + p.h) * TILE - 2);
          this.propsArt.push(art);
          this.objs.push(art);
          if (p.kind === "tower") {
            const band = handMount(p.x * TILE, p.y * TILE, p.w * TILE, p.h * TILE);
            this.faceTexture ??= this.textures.createCanvas("tower-hands", 2 * dial.r, 2 * dial.r)!;
            this.objs.push(this.add.image(band.x, band.y, this.faceTexture.key).setOrigin(0)
              .setScale(band.sx, band.sy).setDepth(art.depth + .1));
            this.hasDial = true; this.updateClock();
          }
          if ((m.id === "town" && p.kind === "mill") || p.kind === "wheel") {
            let x =
                p.kind === "mill" ? p.x * TILE + 7 : (p.x + p.w * 0.5) * TILE,
              y =
                p.kind === "mill"
                  ? (p.y + p.h) * TILE - 23
                  : (p.y + p.h * 0.55) * TILE;
            this.wheel = this.add
              .image(x, y, this.wheelKey(0))
              .setDepth((p.y + p.h) * TILE - 1);
            this.objs.push(this.wheel);
          }
        });
        this.scenery = new Scenery(this, m, this.part, this.windows);
        this.atmosphere = m.id === "town" ? new OutdoorWeather(this, m, this.scenery.wheelFoam) : undefined;
        this.hero = this.add.image(0, 0, this.heroKey(s.face, 0, 0)).setOrigin(0.5, 1);
        this.objs.push(this.hero);
        this.resize();
        el.dataset.daypart = this.part;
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
        if (this.hero) this.position(mid(s.x), mid(s.y), 0);
      }
      position(x: number, y: number, stride: number) {
        const visual = seating.visual(ref.current.reduced);
        if (visual) { x = visual.x; y = visual.y; stride = 0; }
        const m = maps[s.place],
          px = Math.round(x),
          py = Math.round(y),
          clamp = (v: number, max: number) => Math.max(0, Math.min(v, max));
        // Follow the interpolated foot pixel, not a second, delayed trajectory.
        // The on-screen silhouette stays still during a pan, including at reversals.
        this.ox = clamp(px - Math.round(this.vw / 2), m.w * TILE - this.vw);
        this.oy = clamp(
          py - Math.round(this.vh * (m.id === "town" ? 0.7 : 0.55)),
          m.h * TILE - this.vh,
        );
        this.cameras.main.setScroll(this.ox, this.oy);
        const t = ref.current.weather.read(this.part, ref.current.reduced);
        if (t !== this.weatherTime) {
          this.weatherTime = t;
          sampleWindows(this.windows, this.part, t);
        }
        this.atmosphere?.tick(this.part, t, ref.current.reduced, this.ox, this.oy, this.vw, this.vh);
        const light = m.id === "town" ? directLight(this.part, t, px, py) : 1;
        const key = this.heroKey(visual?.face ?? s.face, stride, actorLight(this.part, this.lamps, this.windows, px, py, light), visual?.pose);
        if (this.hero.texture.key !== key) this.hero.setTexture(key);
        this.hero.setPosition(px, py).setDepth(visual?.depth ?? py + 0.2);
        Object.assign(el.dataset, {
          cameraX: String(this.ox),
          cameraY: String(this.oy),
          viewW: String(this.vw),
          viewH: String(this.vh),
        });
      }
      frame(dt: number) {
        if (!this.hero || !live) return;
        const visitorKey = `${s.place}:${s.x}:${s.y}:${seating.onSeat}`;
        if (visitorKey !== lastVisitor) {
          lastVisitor = visitorKey;
          ref.current.onVisitor?.({place:s.place,x:s.x,y:s.y,seated:seating.onSeat});
        }
        if(ref.current.locked && !this.wasLocked)clear();
        this.wasLocked=ref.current.locked;
        if (this.part !== ref.current.part) this.relight(ref.current.part);
        let x = mid(s.x),
          y = mid(s.y),
          stride = 0;
        if (!ref.current.locked) {
          seating.tick(Math.min(dt, 65), ref.current.reduced);
          if (!seating.onSeat && afterRise) { const go = afterRise; afterRise = undefined; go(); }
          if (!leg && !queue.length && seating.arrive(s, s.face)) {
            s = { ...s, face: seating.seat!.face }; persist();
          }
          if (!leg && !seating.onSeat) {
            const f = held.length ? keys[held[held.length - 1]] : queue.shift();
            if (f) {
              if (held.length) queue = [];
              if (s.face !== f) {
                s = { ...s, face: f };
                persist();
              }
              const to = { x: s.x + dirs[f].x, y: s.y + dirs[f].y };
              if (ref.current.allowStep && !ref.current.allowStep({...s, ...to})) {
                for (const k of held) blocked.add(k);
                held = []; queue = []; ref.current.onBoundary?.();
              } else if (pass(maps[s.place], to.x, to.y))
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
              ref.current.step?.(leg.face);
              if (s.place === old && !ref.current.reduced)
                this.scenery?.step(leg.from, leg.to, leg.face);
              leg = null;
              persist();
              if (old !== s.place) {
                if (old === 'town') playEntryMist();
                for (const k of held) blocked.add(k);
                held = [];
                queue = [];
                this.map();
                return;
              }
            }
          }
        }
        this.position(x, y, stride);
        this.updateClock();
        const touch = currentTouch();
        if (playing && this.touchLayer) {
          if (!ref.current.locked) playing.elapsed += Math.min(dt, 65);
          const progress = playing.elapsed / 1900;
          if (progress >= 1) { this.touchLayer.clear(); playing = undefined; }
          else paintTouch(this.touchLayer, playing.spot, ref.current.reduced ? .5 : progress, this.part === 'night');
        }
        if (touchButton.current) {
          const target=ref.current.ui?.dock && active();
          const seatHint=ref.current.ui?.dock && !ref.current.locked && !leg && (seating.onSeat ? 'E 起身' : adjacentSeat(maps[s.place],s,available) ? 'E 坐下' : '');
          touchButton.current.hidden = !touch && !target && !seatHint;
          const message = target ? `E ${ref.current.ui!.label(target.id)}` : touch ? (playing?.spot === touch && touch.kind === 'roadpost'
            ? '← 半盏酒馆　｜　巡查所 ↗' : `E ${touch.label}`) : seatHint;
          if (message && touchButton.current.textContent !== message) touchButton.current.textContent = message;
          cycleButton.current!.hidden=!(target && candidates().length>1);
        }
        if (hint.current) {
          const text = ref.current.ui?.dock || ref.current.locked || touch ? "" : seating.onSeat ? "E 起身 · 也可直接移动" :
            !leg && adjacentSeat(maps[s.place], s, available) && !(ref.current.ui && nearest(ref.current.ui, s)) ? "E 坐下" : "";
          if (hint.current.textContent !== text) hint.current.textContent = text;
        }
        this.marks?.frame(s,this.part,this.lamps,this.windows,this.ox,this.oy,this.vw,this.vh,ref.current.locked,this.weatherTime);
        const wheel =
          this.scenery?.tick(
            dt,
            this.weatherTime,
            ref.current.reduced,
            s,
            this.ox,
            this.oy,
            this.vw,
            this.vh,
          ) ?? 0;
        if (this.wheel) {
          const key = this.wheelKey(wheel);
          if (this.wheel.texture.key !== key) this.wheel.setTexture(key);
        }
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
    const button = touchButton.current!;
    const activate = () => {
      if(ref.current.locked || leg) return;
      const target=active();
      if(target) {clear(); ref.current.ui!.action(target.id);return;}
      if(interact() || !ref.current.ui?.dock) return;
      if(seating.onSeat) {seating.rise();return;}
      const seat=adjacentSeat(maps[s.place],s,available);
      if(seat) sit(seat);
    };
    button.addEventListener('click', activate);
    const switcher=cycleButton.current!;
    switcher.addEventListener('click',cycle);
    return () => {
      live = false;
      seating.reset();
      clear();
      ro.disconnect();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", visibility);
      el.removeEventListener("pointerdown", click);
      button.removeEventListener('click', activate);
      switcher.removeEventListener('click',cycle);
      scene?.marks?.clear();
      scene?.scenery?.destroy();
      scene?.atmosphere?.destroy();
      game.destroy(true);
    };
  }, []);
  return (
    <main className="walk-screen">
      <div
        tabIndex={-1}
        role="img"
        aria-label="寂钟镇，可步行地图"
        ref={host}
        className="walk-surface"
      />
      {props.ui && <div className="echo-marks" ref={overlay} />}
      <span className="seat-hint" ref={hint} />
      <button className="seat-hint touch-hint" type="button" hidden ref={touchButton} />
      <button className="field-cycle" type="button" hidden ref={cycleButton}>Q 换目标</button>
    </main>
  );
}
