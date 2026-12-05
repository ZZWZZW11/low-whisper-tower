// 随机事件（规则书 13.4、13.7）：每天最多 1 个。
// 规则书只列了三个名字（酒馆争吵、药铺断药、雾钟失准），共 8 个里另外 5 个没有内容，这里只实现这三个。
// 效果数值是实现时的占位（decisions.md 第 18 条），等策划替换。
import type { Ctx } from "../core/ctx.ts";
import { addEvent } from "../core/log.ts";
import type { NpcId } from "../core/types.ts";
import { NPC_IDS } from "../core/types.ts";
import { addPsyche } from "../rules/psyche.ts";
import { addSusp } from "../rules/suspicion.ts";

interface RandomEvent {
  id: string;
  name: string;
  /** 可触发的段。 */
  slot: "morning" | "afternoon" | "evening";
  eligible: (ctx: Ctx) => boolean;
  run: (ctx: Ctx) => string;
}

function at(ctx: Ctx, loc: string): NpcId[] {
  return NPC_IDS.filter((i) => ctx.w.npcs[i].alive && !ctx.w.npcs[i].fled && ctx.w.npcs[i].location === loc);
}

const EVENTS: RandomEvent[] = [
  {
    id: "R01", name: "酒馆争吵", slot: "evening",
    eligible: (c) => at(c, "L3").length >= 2,
    run: (c) => {
      const pair = at(c, "L3").slice(0, 2);
      for (const id of pair) addPsyche(c, id, { P: 8 });
      const [a, b] = pair as [NpcId, NpcId];
      addSusp(c, a, b, 4);
      addSusp(c, b, a, 4);
      return `${c.cfg.npcById[a]?.name}和${c.cfg.npcById[b]?.name}在酒馆吵了起来`;
    },
  },
  {
    id: "R02", name: "药铺断药", slot: "morning",
    eligible: (c) => c.w.npcs.N03.alive && !c.w.npcs.N03.fled,
    run: (c) => {
      addPsyche(c, "N03", { P: 10, D: 8 });
      return "药铺的止痛药断了货，白芷满脸焦急";
    },
  },
  {
    id: "R03", name: "雾钟失准", slot: "morning",
    eligible: (c) => c.w.day >= 3,
    run: (c) => {
      for (const id of NPC_IDS) if (c.w.npcs[id].alive && !c.w.npcs[id].fled) addPsyche(c, id, { F: 5 });
      return "晨雾里钟声失了准，有人说听见了第十三下";
    },
  },
];

export function randomEventsList(): { id: string; name: string }[] {
  return EVENTS.map((e) => ({ id: e.id, name: e.name }));
}

/** 段首调用。每天最多 1 个；先看开关和概率，再从该段可触发的事件里按 rng 选一个。 */
export function rollRandomEvent(ctx: Ctx): string | null {
  const { w, cfg, rng } = ctx;
  const p = cfg.p.events;
  if (!p.enabled || w.day < (p.firstDay as number) || w.randomEventDay === w.day) return null;
  const pool = EVENTS.filter((e) => e.slot === w.slot && e.eligible(ctx));
  if (pool.length === 0) return null;
  if (!rng.chance(p.dailyChance as number)) return null;
  const ev = rng.pick(pool);
  w.randomEventDay = w.day;
  const text = ev.run(ctx);
  addEvent(w, { kind: "random_event", actor: "SYSTEM", text: `${ev.name}：${text}`, visibility: "public", data: { id: ev.id } });
  w.tavernRumors.push({ text, day: w.day, slot: w.slot });
  return `${ev.name}：${text}`;
}

