// NPC 心理（规则书 5.x）。F 恐惧、D 欲望、G 愧疚、P 压力，0–100。
import type { Ctx } from "../core/ctx.ts";
import { clamp } from "../core/rng.ts";
import { getSusp } from "../core/state.ts";
import type { Mood, NpcId, Psyche } from "../core/types.ts";
import { NPC_IDS } from "../core/types.ts";

export function addPsyche(ctx: Ctx, id: NpcId, d: Partial<Psyche>): void {
  const ps = ctx.w.npcs[id].psyche;
  for (const k of ["F", "D", "G", "P"] as const) {
    const v = d[k];
    if (v !== undefined) ps[k] = clamp(ps[k] + Math.trunc(v), 0, 100);
  }
}

/** 每日晨钟回落：F −5、P −4、G −1，D 不回落，不低于初值的一半。 */
export function psycheDecay(ctx: Ctx): void {
  const dec = ctx.cfg.p.psyche.decay as Record<string, number>;
  const ratio = ctx.cfg.p.psyche.decayFloorRatio as number;
  for (const id of NPC_IDS) {
    const n = ctx.w.npcs[id];
    if (!n.alive) continue;
    for (const k of ["F", "G", "P"] as const) {
      const floor = Math.floor(n.psycheStart[k] * ratio);
      if (n.psyche[k] > floor) n.psyche[k] = Math.max(floor, n.psyche[k] - (dec[k] as number));
    }
  }
}

/** 5.3：状态到心声情绪。多项满足取最高；差距小于 gap 时按 tick 轮流。 */
export function moodOf(ctx: Ctx, id: NpcId): { mood: Mood; about?: string } {
  const { w, cfg } = ctx;
  const th = cfg.p.psyche.mood as Record<string, number>;
  const ps = w.npcs[id].psyche;
  const cand: { mood: Mood; v: number; about?: string }[] = [];
  if (ps.F >= th["F"]!) cand.push({ mood: "惧", v: ps.F });
  if (ps.G >= th["G"]!) cand.push({ mood: "愧", v: ps.G });
  if (ps.D >= th["D"]!) cand.push({ mood: "贪", v: ps.D });
  if (ps.P >= th["P"]!) cand.push({ mood: "躁", v: ps.P });
  let top: { id: string; v: number } | null = null;
  for (const t of [...NPC_IDS, "PLAYER"] as string[]) {
    if (t === id || (t !== "PLAYER" && !w.npcs[t as NpcId].alive)) continue;
    const s = getSusp(w, id, t);
    if (!top || s > top.v) top = { id: t, v: s };
  }
  if (top && top.v >= th["suspect"]!) cand.push({ mood: "疑", v: top.v, about: top.id });
  if (cand.length === 0) return { mood: "静" };
  cand.sort((a, b) => b.v - a.v);
  const first = cand[0]!;
  const near = cand.filter((c) => first.v - c.v < th["tieGap"]!);
  const pick = near[w.tick % near.length]!;
  return pick.about ? { mood: pick.mood, about: pick.about } : { mood: pick.mood };
}
