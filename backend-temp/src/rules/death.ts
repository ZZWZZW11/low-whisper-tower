// 死亡、逃亡与归因（规则书 夜间 5、11.4、12）。
import type { Ctx } from "../core/ctx.ts";
import { addClue, addEvent } from "../core/log.ts";
import { aliveNpcs } from "../core/state.ts";
import type { Actor, Attribution, GameEvent, LocId, NpcId } from "../core/types.ts";
import { NPC_IDS } from "../core/types.ts";
import { addPsyche } from "./psyche.ts";
import { addDanger } from "./town.ts";

export function present(ctx: Ctx, loc: LocId | null, except?: NpcId): NpcId[] {
  if (!loc) return [];
  return NPC_IDS.filter((id) => id !== except && ctx.w.npcs[id].alive && !ctx.w.npcs[id].fled && ctx.w.npcs[id].location === loc);
}

export interface KillOpts {
  victim: NpcId;
  source: Attribution["source"];
  actionId: string;
  actor: Actor | "SYSTEM";
  location: LocId;
  result: string;
  text: string;
  /** 集会处死：危险值额外 +3。 */
  execution?: boolean;
  /** 额外目击者（现场的人自动计入）。 */
  witnesses?: Actor[];
  /** 玩家是否在场，在场则玩家也是目击者。 */
  playerPresent?: boolean;
}

/** 写入死亡：事件、归因、危险值、亲友与目击者的心理、现场痕迹、次日公告。 */
export function killNpc(ctx: Ctx, o: KillOpts): GameEvent {
  const { w, cfg } = ctx;
  const n = w.npcs[o.victim];
  const onScene = present(ctx, o.location, o.victim);
  const witnesses = new Set<Actor>([...onScene, ...(o.witnesses ?? [])]);
  if (o.playerPresent) witnesses.add("PLAYER");
  n.alive = false;
  n.location = null;
  const ev = addEvent(w, {
    kind: "death", actor: o.actor, target: o.victim, location: o.location, text: o.text,
    visibility: o.source === "集会" ? "public" : "present", knownBy: [...witnesses],
    attribution: { source: o.source, actionId: o.actionId, actor: o.actor, victim: o.victim, location: o.location, result: o.result },
  });
  addDanger(ctx, cfg.p.danger.perDeath as number, `${o.victim} 死亡`);
  if (o.execution) addDanger(ctx, cfg.p.danger.perVerdictExtra as number, `${o.victim} 被集会处置`);
  // 目击死亡 F+25 G+10；亲友 F+25 G+10。同一个人只算一次。集会处死不算「目击」，只算亲友（规则书 集会 5、19.1）。
  // 亲友用 kinDeath（愧疚 +12，见 params 备注），目击者用 witnessDeath；两者都是则取亲友值，只算一次。
  const hit = new Set<NpcId>();
  const kins = new Set<NpcId>(cfg.content.kin[o.victim] ?? []);
  if (o.source !== "集会") for (const wt of witnesses) if (wt !== "PLAYER" && wt !== o.victim) hit.add(wt);
  for (const kin of kins) hit.add(kin);
  for (const id of hit) {
    if (!w.npcs[id].alive) continue;
    addPsyche(ctx, id, (kins.has(id) ? cfg.p.psyche.kinDeath : cfg.p.psyche.witnessDeath) as { F: number; G: number });
  }
  if (witnesses.has("PLAYER")) addClue(w, o.text, "我看到");
  const cause = o.source === "玩家" ? "死因不明" : o.text;
  w.pendingAnnouncements.push(`${cfg.npcById[o.victim]?.name ?? o.victim}已死亡：${cause}`);
  w.traces.push({ id: `T${String(++w.counters.T).padStart(3, "0")}`, location: o.location, text: `${cfg.npcById[o.victim]?.name ?? o.victim}的遗留痕迹`, day: w.day, slot: w.slot, found: false });
  w.tavernRumors.push({ text: `${cfg.npcById[o.victim]?.name ?? o.victim}的死讯在镇上传开`, day: w.day, slot: w.slot, eventId: ev.id });
  return ev;
}

/** 逃亡或驱逐：离镇，仍算存活，日程清空。 */
export function banishNpc(ctx: Ctx, id: NpcId, why: string, location: LocId, source: Attribution["source"], extraDanger = 0): GameEvent {
  const { w, cfg } = ctx;
  const n = w.npcs[id];
  n.fled = true;
  n.location = null;
  const ev = addEvent(w, {
    kind: "leave", actor: "SYSTEM", target: id, location, text: why, visibility: "public",
    attribution: { source, actionId: "LEAVE", actor: "SYSTEM", victim: id, location, result: "离镇" },
  });
  if (extraDanger) addDanger(ctx, extraDanger, `${id} 被驱逐`);
  w.pendingAnnouncements.push(`${cfg.npcById[id]?.name ?? id}离开了寂钟镇：${why}`);
  return ev;
}

/** 终局计数：初始镇民中死亡者的归因。逃亡者不算死亡。 */
export function deathCounts(ctx: Ctx): { total: number; byTown: number; byPlayer: number; survivors: NpcId[] } {
  const { w } = ctx;
  let total = 0;
  let byTown = 0;
  let byPlayer = 0;
  for (const id of NPC_IDS) {
    if (w.npcs[id].alive) continue;
    total++;
    const ev = w.events.find((e) => e.kind === "death" && e.target === id);
    const src = ev?.attribution?.source;
    if (src === "镇民" || src === "集体" || src === "集会") byTown++;
    else if (src === "玩家") byPlayer++;
  }
  const survivors = NPC_IDS.filter((id) => w.npcs[id].alive);
  return { total, byTown, byPlayer, survivors: survivors.slice() };
}

export function aliveCount(ctx: Ctx): number {
  return aliveNpcs(ctx.w).length;
}
