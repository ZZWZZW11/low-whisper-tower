import {
  anchors,
  distance,
  isNpc,
  type Npc,
} from "./shared.ts";
import {
  actorLight,
  type Daypart,
  type Lamp,
  type WindowLight,
} from "../roam/daylight";
import { directLight } from "../roam/weather";
import { gradeSprite } from "../roam/lightArt";
import { TILE, type Save } from "../roam/world";
import { residentArt, type Figure } from "./actors";
import { localSprite } from "./localArt";
import type * as Phaser from "phaser";
import { wrapAssembly, placeAssembly, type Rect } from "./assemblyBubbles";
import {nearTargets,type FieldTarget} from '../roam/fieldTargets';
export type MapAnchor = FieldTarget & { figure?:Figure; caption?:string; ambient?:string; from?: {x:number;y:number}; stepMs?:number};
export type MapUi = {
  turn: number;
  actors?: MapAnchor[];
  dock?: boolean;
  assembly?: boolean;
  action(id:string):void;
  label(id:string):string;
};
export const shownAnchors = (ui: MapUi, place: Save["place"]):MapAnchor[] =>
  ui.actors ?? anchors(ui.turn, place);
export const nearest = (ui: MapUi, s: Save) =>
  ui.dock ? nearTargets(s,ui.actors ?? [])[0] : shownAnchors(ui, s.place)
    .filter((a) => a.place === s.place && distance(a, s) <= 2)
    .sort((a, b) => distance(a, s) - distance(b, s))[0];
const isFigure = (id: string): id is Npc | "qi" =>
  id === "qi" || isNpc(id);
const thoughts: Record<Npc, [string, string, string]> = {
  liu: ["◎", "价码", "这话，能换几盏好酒……"],
  bai: ["﹖", "来处", "这句话究竟打哪儿来的……"],
  he: ["≡", "班次", "先对时辰，再看谁签的字。"],
};
// World-space depth for figures; HTML text stays sharp at every camera scale.
export class EchoMarks {
  private items: {
    a: MapAnchor;
    sprite?: Phaser.GameObjects.Image;
    tween?: Phaser.Tweens.Tween;
    el: HTMLDivElement;
    btn: HTMLButtonElement;
    thought: HTMLSpanElement;
  }[] = [];
  private key = "";
  private lastNear = "";
  private born = 0;
  private lastWeather = NaN;
  constructor(
    private scene: Phaser.Scene,
    private root: HTMLElement,
    private ui: () => MapUi,
  ) {}
  frame(
    s: Save,
    part: Daypart,
    lamps: Lamp[],
    windows: WindowLight[],
    ox: number,
    oy: number,
    vw: number,
    vh: number,
    locked: boolean,
    weatherTime: number,
  ) {
    const ui = this.ui(),
      key = [
        ui.turn,
        ui.actors?.map((a) => ui.dock ? a.id : `${a.id}:${a.x}:${a.y}`).join(","),
        s.place,
        part,
      ].join("/");
    if (key !== this.key) {
      this.clear();
      this.key = key;
      this.born = this.scene.time.now;
      for (const a of shownAnchors(ui, s.place)) this.add(a, part);
    }
    // Keep scene objects alive while a resident walks; move the sprite continuously.
    if (ui.dock) for (const item of this.items) {
      const current=ui.actors?.find(a=>a.id===item.a.id);
      if (!current) continue;
      if (item.sprite && (current.x !== item.a.x || current.y !== item.a.y)) {
        item.tween?.stop();
        const sprite=item.sprite;
        item.tween=this.scene.tweens.add({targets:sprite, x:(current.x+.5)*TILE, y:(current.y+.5)*TILE,
          duration:current.stepMs ?? 280, ease:"Linear", onUpdate:()=>sprite.setDepth(sprite.y+.1)});
        if (locked) item.tween.pause();
      }
      item.a=current;
      if (item.tween) { if (locked && !item.tween.paused) item.tween.pause(); else if (!locked && item.tween.paused) item.tween.resume(); }
    }
    if (weatherTime !== this.lastWeather) {
      this.lastWeather = weatherTime;
      for (const { a, sprite } of this.items)
        if (sprite && (a.figure || isFigure(a.id))) {
          const natural =
            s.place === "town"
              ? directLight(part, weatherTime, sprite.x, sprite.y)
              : 1;
          const texture = this.actorKey(
            a.figure ?? a.id as Figure,
            part,
            actorLight(part, lamps, windows, sprite.x, sprite.y, natural),
          );
          if (sprite.texture.key !== texture) sprite.setTexture(texture);
        }
    }
    if (ui.dock) {
      const rootRect=this.root.getBoundingClientRect();
      const blocked:Rect[] = [];
      if (ui.assembly) {
        const elements=this.root.closest(".seven")?.querySelectorAll(".seven-hud, .seven-tools, .touch-hint:not([hidden]), .field-cycle:not([hidden])") ?? [];
        for(const element of elements) {const r=element.getBoundingClientRect(); if(r.width && r.height) blocked.push({x:r.left-rootRect.left,y:r.top-rootRect.top,width:r.width,height:r.height});}
      }
      for (const item of this.items) {
        const current = ui.actors?.find(a => a.id === item.a.id);
        const text = current?.ambient ?? "";
        const x = ((item.sprite?.x ?? (item.a.x + 0.5) * TILE) - ox) / vw;
        const y = ((item.sprite?.y ?? (item.a.y + 0.5) * TILE) - 32 - oy) / vh;
        item.el.hidden = locked || !text || x < 0 || x > 1 || y < 0 || y > 1;
        item.btn.hidden = true; item.thought.hidden = !text;
        item.thought.style.whiteSpace = ui.assembly ? "pre-line" : "";
        const formatted=ui.assembly ? wrapAssembly(text) : text;
        if(item.thought.textContent !== formatted) item.thought.textContent = formatted;
        if (item.el.hidden) continue;
        if(ui.assembly) {
          item.el.style.transform="none";
          const rect=placeAssembly(rootRect.width,rootRect.height,x*rootRect.width,y*rootRect.height,item.el.offsetWidth,item.el.offsetHeight,blocked);
          if(!rect) {item.el.hidden=true;continue;}
          item.el.style.left=`${rect.x}px`;item.el.style.top=`${rect.y}px`;blocked.push(rect);
        } else {
          item.el.style.transform="";item.el.style.left=`${100*x}%`;item.el.style.top=`${100*y}%`;
        }
      }
      return;
    }
    const near = this.items
      .filter((i) => distance(i.a, s) <= 2)
      .map((i) => i.a.id)
      .join(":");
    if (near !== this.lastNear) {
      this.born = this.scene.time.now;
      this.lastNear = near;
    }
    for (const { a, el, btn, thought } of this.items) {
      const d = distance(a, s),
        npc = !!a.figure || isFigure(a.id),
        x = ((a.x + 0.5) * TILE - ox) / vw,
        y = ((a.y + 0.5) * TILE - (npc ? 26 : 16) - oy) / vh;
      el.hidden = locked || x < 0 || x > 1 || y < 0 || y > 1;
      if (el.hidden) continue;
      el.style.left = `${100 * x}%`;
      el.style.top = `${100 * y}%`;
      const label = ui.label(a.id);
      if (btn.lastElementChild?.textContent !== label)
        btn.lastElementChild!.textContent = label;
      btn.hidden = d > 2;
      if (npc && !ui.actors) {
        const [icon, word, line] = thoughts[a.id as Npc],
          age = this.scene.time.now - this.born;
        const show = age < 4000;
        thought.hidden = !show;
        const t =
          d <= 2
            ? `${icon} 心声 · ${line}`
            : d <= 5
              ? `${icon} ${word}……`
              : icon;
        if (thought.textContent !== t) thought.textContent = t;
        thought.setAttribute(
          "aria-label",
          d <= 2 ? `心声：${line}` : "心声碎片",
        );
      } else if (a.caption && d > 2) {
        thought.hidden = false;
        if (thought.textContent !== a.caption) thought.textContent = a.caption;
      } else thought.hidden = true;
    }
  }
  private actorKey(id: Figure, part: Daypart, light: number) {
    const key = `town-resident:${id}:${part}:${light}:${localSprite(id) ? "art" : "vec"}`;
    if (!this.scene.textures.exists(key))
      this.scene.textures.addCanvas(
        key,
        gradeSprite(residentArt(id), part, light),
      );
    return key;
  }
  private add(a: MapAnchor, part: Daypart) {
    let sprite: Phaser.GameObjects.Image | undefined;
    if (a.figure || isFigure(a.id)) {
      const x = (a.x + 0.5) * TILE,
        y = (a.y + 0.5) * TILE;
      sprite = this.scene.add
        .image(x, y, this.actorKey(a.figure ?? a.id as Figure, part, 0))
        .setOrigin(0.5, 1)
        .setDepth(y + 0.1);
    }
    const el = document.createElement("div");
    el.hidden = true;
    el.className = "echo-mark";
    const thought = document.createElement("span");
    thought.className = "echo-thought";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "echo-target";
    const e = document.createElement("kbd");
    e.textContent = "E";
    btn.append(e, document.createElement("span"));
    btn.onclick = () => this.ui().action(a.id);
    el.append(thought, btn);
    this.root.append(el);
    this.items.push({ a, sprite, el, btn, thought });
  }
  clear() {
    for (const i of this.items) {
      i.el.remove();
      i.tween?.stop();
      i.sprite?.destroy();
    }
    this.items = [];
    this.key = "";
    this.lastWeather = NaN;
  }
}
