// 场景：距离、听者、可见 NPC。距离用格数，每段开始随机分配，走近不耗 AP。
import type { Ctx } from "../core/ctx.ts";
import type { Actor, LocId, NpcId } from "../core/types.ts";
import { NPC_IDS } from "../core/types.ts";

export function npcsHere(ctx: Ctx, loc: LocId | null = ctx.w.player.location): NpcId[] {
  if (!loc) return [];
  return NPC_IDS.filter((id) => ctx.w.npcs[id].alive && !ctx.w.npcs[id].fled && ctx.w.npcs[id].location === loc);
}

/** 这个人还在镇上：活着，也没逃走。指控、借口吻、作证的对象都要满足。 */
export function inTown(ctx: Ctx, id: NpcId): boolean {
  const n = ctx.w.npcs[id];
  return n.alive && !n.fled;
}

/** 本段开始时给玩家所在地点的每名 NPC 分配距离（1–5 格）。 */
export function assignDistances(ctx: Ctx): void {
  const { w, rng } = ctx;
  w.npcDist = {};
  for (const id of npcsHere(ctx)) w.npcDist[id] = rng.int(1, 5);
}

export function distTo(ctx: Ctx, id: NpcId): number {
  return ctx.w.npcDist[id] ?? 99;
}

/** 走近一个 NPC，距离变 1。不耗 AP。 */
export function walkTo(ctx: Ctx, id: NpcId): void {
  ctx.w.npcDist[id] = 1;
}

/** 玩家说话时实际听到的人：对话对象，加上 ≤talkRange 格内的其他人。 */
export function hearersOfPlayer(ctx: Ctx, target?: NpcId): NpcId[] {
  const range = ctx.cfg.p.dialogue.talkRange as number;
  const set = new Set<NpcId>();
  if (target) set.add(target);
  for (const id of npcsHere(ctx)) if (distTo(ctx, id) <= range) set.add(id);
  return [...set];
}

/** 谁看得见玩家：同地点所有人（视线未被遮挡的简化）。躲在磨坊暗处免。 */
export function watchersOfPlayer(ctx: Ctx): NpcId[] {
  const { w } = ctx;
  // 2 级被腐化者夜里替玩家望风：不算目击者（规则书 10.3）
  const all = npcsHere(ctx).filter((id) => !(w.slot === "evening" && w.npcs[id].corruption >= 2));
  if (w.player.location === "L6") return all.filter((id) => distTo(ctx, id) <= 2);
  return all;
}

export function isAt(ctx: Ctx, a: Actor, loc: LocId): boolean {
  if (a === "PLAYER") return ctx.w.player.location === loc;
  return ctx.w.npcs[a].location === loc;
}
