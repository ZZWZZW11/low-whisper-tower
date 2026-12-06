// 怀疑度（规则书 8.1、8.2、指标 1、指标 2）。观察者→对象，0–100，向零取整。
import type { Ctx } from "../core/ctx.ts";
import { clamp } from "../core/rng.ts";
import { aliveNpcs, getSusp } from "../core/state.ts";
import { pairKey } from "../core/types.ts";
import type { Actor, NpcId } from "../core/types.ts";

/**
 * 增减怀疑度。source 非空时按「同一原始来源对同一观察者每日只计一次，取最大值」去重（仅对正增量）。
 * 返回实际生效的增量。
 */
export function addSusp(ctx: Ctx, obs: Actor, target: string, delta: number, source?: string): number {
  const { w, cfg } = ctx;
  if (obs === "PLAYER" || obs === target) return 0;
  // 怀疑不指向死者：对话和传闻可以提到已故的人，但不累加怀疑值。逃亡者仍算存活，照常累加。
  if (target !== "PLAYER" && w.npcs[target as NpcId]?.alive === false) return 0;
  const d = Math.trunc(delta);
  if (d === 0) return 0;
  let eff = d;
  if (source && d > 0) {
    const key = `${obs}|${target}|${source}|D${w.day}`;
    const prev = w.suspSources[key] ?? 0;
    if (d <= prev) return 0;
    eff = d - prev;
    w.suspSources[key] = d;
  }
  const k = pairKey(obs, target);
  const before = w.suspicion[k] ?? cfg.defaultSusp;
  const after = clamp(before + eff, cfg.p.suspicion.min, cfg.p.suspicion.max);
  w.suspicion[k] = after;
  return after - before;
}

/** 每日回落 −3，不低于初值。 */
export function dailyDecay(ctx: Ctx): void {
  const { w, cfg } = ctx;
  const dec = cfg.p.suspicion.dailyDecay as number;
  for (const k of Object.keys(w.suspicion)) {
    const init = w.suspInit[k] ?? cfg.defaultSusp;
    const cur = w.suspicion[k] as number;
    if (cur > init) w.suspicion[k] = Math.max(init, cur - dec);
  }
}

/** 指标 2：存活镇民对玩家怀疑的平均值，缺席者按 10 计。 */
export function playerSuspAvg(ctx: Ctx, absent: readonly NpcId[] = []): number {
  const { w } = ctx;
  const ids = aliveNpcs(w);
  if (ids.length === 0) return 0;
  let sum = 0;
  for (const id of ids) sum += absent.includes(id) ? 10 : getSusp(w, id, "PLAYER");
  return sum / ids.length;
}

/** 质询门槛：贺铁 40，其余 50。 */
export function questionThreshold(ctx: Ctx, id: NpcId): number {
  const n = ctx.cfg.npcById[id];
  return n?.investigateThreshold ?? (ctx.cfg.p.thresholds.question as number);
}

/** 对某对象怀疑最高的存活镇民（不含对象自己），用于暴动目标等。同分取编号小者。 */
export function mostSuspected(ctx: Ctx): { id: NpcId; avg: number } | null {
  const { w } = ctx;
  const ids = aliveNpcs(w);
  let best: { id: NpcId; avg: number } | null = null;
  for (const t of ids) {
    const others = ids.filter((o) => o !== t);
    if (others.length === 0) continue;
    const avg = others.reduce((s, o) => s + getSusp(w, o, t), 0) / others.length;
    if (!best || avg > best.avg) best = { id: t, avg };
  }
  return best;
}
