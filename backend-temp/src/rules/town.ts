// 小镇指标（规则书 指标 3、指标 5、11.x）和危险值（3.2、指标 4）。
import type { Ctx } from "../core/ctx.ts";
import { clamp } from "../core/rng.ts";
import { aliveNpcs, getSusp } from "../core/state.ts";
import { pairKey } from "../core/types.ts";

/**
 * 指标 3：S = 100 × Σ[w·(s−10)] ÷ (90·Σw)。
 * 对象是存活镇民的有序对（A→B 与 B→A 各算一对），不含对玩家的怀疑。公开指认过的对 w=2。
 * 存活 ≤1 人时 S=0。
 */
export function townSuspicion(ctx: Ctx): number {
  const { w, cfg } = ctx;
  const ids = aliveNpcs(w);
  if (ids.length <= 1) return 0;
  const wAcc = cfg.p.town.accuseWeight as number;
  let num = 0;
  let den = 0;
  for (const a of ids) {
    for (const b of ids) {
      if (a === b) continue;
      const wt = w.accusedPairs[pairKey(a, b)] ? wAcc : 1;
      num += wt * (getSusp(w, a, b) - 10);
      den += wt;
    }
  }
  if (den === 0) return 0;
  return clamp((100 * num) / (90 * den), 0, 100);
}

/** 指标 5：恐慌 P_town = 存活镇民恐惧平均值。 */
export function panicTown(ctx: Ctx): number {
  const { w } = ctx;
  const ids = aliveNpcs(w);
  if (ids.length === 0) return 0;
  return ids.reduce((s, id) => s + w.npcs[id].psyche.F, 0) / ids.length;
}

/** 恐慌 ≥ 阈值时，群体事件阈值下调 5。 */
export function panicShift(ctx: Ctx): number {
  const t = ctx.cfg.p.town;
  return panicTown(ctx) >= t.panicThreshold ? (t.panicThresholdShift as number) : 0;
}

/** 增减危险值，记入复盘日志。返回实际变化量。 */
export function addDanger(ctx: Ctx, delta: number, why: string): number {
  const { w, cfg } = ctx;
  const p = cfg.p.player;
  const before = w.player.danger;
  const after = clamp(before + Math.trunc(delta), p.dangerMin, p.dangerMax);
  w.player.danger = after;
  if (after !== before) w.dangerLog.push({ day: w.day, slot: w.slot, delta: after - before, why, after });
  return after - before;
}

/** 每段结束：危险值 += ⌊S÷25⌋。除数来自配置，迭代时可调。 */
export function slotEndDanger(ctx: Ctx): number {
  const s = townSuspicion(ctx);
  const add = Math.floor(s / (ctx.cfg.p.danger.perSlotDivisor as number));
  ctx.w.metrics["S_last"] = Math.round(s * 10) / 10;
  if (add > 0) addDanger(ctx, add, `每段结束 S=${s.toFixed(1)}`);
  return add;
}
