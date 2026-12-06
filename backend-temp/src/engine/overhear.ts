// 旁观、旁听、加入谈话（规则书 7.9、第 18 块）。
// 默认旁观：不花 AP，只看到双方各一个心声碎片（由 view 的在场列表给出）。
// 旁听：1 AP，≤3 格，看到完整对话，不影响内容；被察觉概率 10% + 5%×(3−距离)，被察觉则双方对玩家怀疑 +8 并结束对话。
// 加入：1 AP，≤2 格，可发言，最多 2 轮，发言写入双方记忆并影响走向。
import type { Ctx } from "../core/ctx.ts";
import { addClue, addMemory } from "../core/log.ts";
import type { LocId, NpcId } from "../core/types.ts";
import { NPC_IDS } from "../core/types.ts";
import { deliverClaim, makeClaim, retellWords } from "../rules/rumor.ts";
import { addSusp } from "../rules/suspicion.ts";
import { done, fail, spendAp } from "./actions.ts";
import type { ActResult } from "./actions.ts";
import { distTo } from "./scene.ts";

/** 选址后：把玩家所在地点本段「A 向 B 转述」的计划展开成可旁听的谈话。效果仍在段末由 resolveBehaviors 结算。 */
export function prepareScene(ctx: Ctx): void {
  const { w, cfg } = ctx;
  w.scene = [];
  for (const id of NPC_IDS) {
    const p = w.npcPlan[id];
    if (!p || p.behavior !== "B01" || !p.claimId || !p.target) continue;
    const a = w.npcs[id];
    const b = w.npcs[p.target as NpcId];
    if (!a.alive || !b.alive || a.location !== w.player.location || b.location !== w.player.location) continue;
    const c = w.claims.find((x) => x.id === p.claimId);
    if (!c) continue;
    w.scene.push({
      id: `S${w.scene.length + 1}`, a: id, b: p.target as NpcId, behavior: "B01", claimId: c.id,
      lines: [`${cfg.npcById[id]?.name}：「${retellWords(ctx, id, c)}」`, `${cfg.npcById[p.target as NpcId]?.name}：（听着，没有当场表态）`],
      eavesdropped: false, joined: false, caught: false,
    });
  }
}

function nearest(ctx: Ctx, a: NpcId, b: NpcId): number {
  return Math.min(distTo(ctx, a), distTo(ctx, b));
}

export function eavesdrop(ctx: Ctx, talkId: string): ActResult {
  const { w, cfg, rng } = ctx;
  const d = cfg.p.dialogue.eavesdrop;
  const t = w.scene.find((s) => s.id === talkId);
  if (!t) return fail("没有这场谈话");
  if (t.caught) return fail("对话已经结束");
  if (t.eavesdropped) return fail("你已经听过了");
  const dist = nearest(ctx, t.a, t.b);
  if (dist > d.range) return fail(`离得太远（${dist} 格，最远 ${d.range} 格）`);
  if (!spendAp(ctx, cfg.p.actionsCost.eavesdrop)) return fail("行动点不足");
  const rate = d.base + d.perStep * (d.range - dist);
  if (rng.chance(rate)) {
    t.caught = true;
    for (const id of [t.a, t.b]) addSusp(ctx, id, "PLAYER", cfg.p.exposure.joinCaught, `overhear:${w.tick}`);
    const plan = w.npcPlan[t.a];
    if (plan) plan.behavior = "STAY"; // 对话被打断，不再转述
    return { ok: false, msg: "你被发现在偷听，两人停下了谈话", data: { caught: true } };
  }
  t.eavesdropped = true;
  for (const l of t.lines) addClue(w, l, "我看到");
  return done(`你听到了完整的对话：\n  ${t.lines.join("\n  ")}`);
}

export function join(ctx: Ctx, talkId: string, text: string, about?: string): ActResult {
  const { w, cfg } = ctx;
  const t = w.scene.find((s) => s.id === talkId);
  if (!t) return fail("没有这场谈话");
  if (t.caught) return fail("对话已经结束");
  const dist = nearest(ctx, t.a, t.b);
  if (dist > cfg.p.dialogue.joinRange) return fail(`离得太远（${dist} 格，要 ≤${cfg.p.dialogue.joinRange} 格）`);
  const key = `join:${w.day}${w.slot}:${t.id}`;
  const used = (w.flags[key] as number | undefined) ?? 0;
  if (used >= cfg.p.dialogue.join.maxRounds) return fail("这场谈话你最多只能说两轮");
  if (!text.trim()) return fail("说点什么");
  if (!spendAp(ctx, cfg.p.actionsCost.join)) return fail("行动点不足");
  w.flags[key] = used + 1;
  t.joined = true;
  const loc = w.player.location as LocId;
  const notes: string[] = [];
  if (about && about !== "PLAYER") {
    const claim = makeClaim(ctx, { kind: "accuse", subject: about, text, origin: "PLAYER", speaker: "PLAYER", location: loc });
    // 发言权重 = 对方对玩家的信任÷100 已在 deliverClaim 的信任项里体现，这里不再重复乘
    for (const x of deliverClaim(ctx, claim, "PLAYER", [t.a, t.b], 1, 1)) if (x.delta !== 0) notes.push(`${cfg.npcById[x.hearer]?.name}对${cfg.npcById[about]?.name}的怀疑 ${x.delta > 0 ? "+" : ""}${x.delta}`);
  } else {
    for (const id of [t.a, t.b]) addMemory(w, { holder: id, kind: "heard", text, speaker: "PLAYER", location: loc });
  }
  t.lines.push(`你：「${text}」`);
  return done(`你加入了谈话：「${text}」${notes.length ? "\n  → " + notes.join("；") : ""}`);
}
