// 矛盾检测（规则书 7.4）。NPC 推断的一环：发现「谁的话对不上」，再决定追问、怀疑或拿去质询。
// 只在 NPC 自己的记忆里找，不读世界真值。三类：
//   same_speaker：同一说话人对同一话题前后说法不同，听者怀疑 +10 并追问一次。
//   cross_speaker：两个人对同一话题说法冲突，记为质询材料，不直接改怀疑。
//   claim_vs_evidence：听到的说法被自己持有的证据推翻，对说话人怀疑 +10。
import type { Ctx } from "../core/ctx.ts";
import type { Claim, Contradiction, Evidence, NpcId } from "../core/types.ts";
import { addSusp } from "./suspicion.ts";

function has(ctx: Ctx, holder: NpcId, a: string, b: string): boolean {
  return ctx.w.contradictions.some((k) => k.holder === holder && ((k.a === a && k.b === b) || (k.a === b && k.b === a)));
}

function push(ctx: Ctx, k: Omit<Contradiction, "id" | "day" | "slot" | "asked">): Contradiction {
  const c: Contradiction = { id: `K${String(ctx.w.contradictions.length + 1).padStart(3, "0")}`, day: ctx.w.day, slot: ctx.w.slot, asked: false, ...k };
  ctx.w.contradictions.push(c);
  return c;
}

/** 听者听到的主张里，该话题的命题集合：{ 说话人 → 命题 }。 */
function heardProps(ctx: Ctx, holder: NpcId, topic: string, subject: string): Claim[] {
  return ctx.w.claims.filter((c) => c.topic === topic && c.subject === subject && c.prop !== undefined && c.hearers.includes(holder));
}

export interface Found { contradiction: Contradiction; dSusp: number }

/**
 * 新主张送达 holder 之后调用。返回本次新发现的矛盾（可能为空）。
 * 说话人取「最初的主张人」：转述算转述者说的，但同一原始来源去重靠 origin。
 */
export function detectOnHear(ctx: Ctx, holder: NpcId, claim: Claim): Found[] {
  const { w, cfg } = ctx;
  const out: Found[] = [];
  if (!claim.topic || claim.prop === undefined) return out;
  const bonus = cfg.p.dialogue.contradictionSuspicion as number;
  // 1) 与同一话题已听到的其他主张比较
  for (const prev of heardProps(ctx, holder, claim.topic, claim.subject)) {
    if (prev.id === claim.id || prev.prop === claim.prop) continue;
    if (has(ctx, holder, prev.id, claim.id)) continue;
    const sameSpeaker = prev.origin === claim.origin && prev.origin !== "ANON";
    if (sameSpeaker) {
      const k = push(ctx, { holder, kind: "same_speaker", a: prev.id, b: claim.id, speakerA: prev.origin, speakerB: claim.origin, subject: claim.subject });
      const d = claim.origin === "PLAYER" ? 0 : addSusp(ctx, holder, claim.origin, bonus, `contra:${k.id}`);
      const dd = claim.origin === "PLAYER" ? addSusp(ctx, holder, "PLAYER", bonus, `contra:${k.id}`) : 0;
      out.push({ contradiction: k, dSusp: d + dd });
    } else {
      const k = push(ctx, { holder, kind: "cross_speaker", a: prev.id, b: claim.id, speakerA: prev.origin, speakerB: claim.origin, subject: claim.subject });
      out.push({ contradiction: k, dSusp: 0 });
    }
  }
  // 2) 与自己持有的证据比较
  for (const e of w.evidence) {
    if (!e.knownBy.includes(holder) || e.destroyed || e.topic !== claim.topic || !e.refutes?.includes(claim.prop)) continue;
    if (has(ctx, holder, claim.id, e.id)) continue;
    const k = push(ctx, { holder, kind: "claim_vs_evidence", a: claim.id, b: e.id, speakerA: claim.origin, speakerB: null, subject: claim.subject });
    const d = claim.origin === "PLAYER" || claim.origin === "ANON" ? 0 : addSusp(ctx, holder, claim.origin, bonus, `contra:${k.id}`);
    const dp = claim.origin === "PLAYER" ? addSusp(ctx, holder, "PLAYER", bonus, `contra:${k.id}`) : 0;
    out.push({ contradiction: k, dSusp: d + dp });
  }
  return out;
}

/** 新证据被 holder 得知之后调用：检查他听过的主张有没有被推翻。 */
export function detectOnEvidence(ctx: Ctx, holder: NpcId, ev: Evidence): Found[] {
  const out: Found[] = [];
  if (!ev.topic || !ev.refutes) return out;
  const bonus = ctx.cfg.p.dialogue.contradictionSuspicion as number;
  for (const c of ctx.w.claims) {
    if (c.topic !== ev.topic || c.prop === undefined || !ev.refutes.includes(c.prop) || !c.hearers.includes(holder)) continue;
    if (has(ctx, holder, c.id, ev.id)) continue;
    const k = push(ctx, { holder, kind: "claim_vs_evidence", a: c.id, b: ev.id, speakerA: c.origin, speakerB: null, subject: c.subject });
    const d = c.origin === "ANON" ? 0 : addSusp(ctx, holder, c.origin, bonus, `contra:${k.id}`);
    out.push({ contradiction: k, dSusp: d });
  }
  return out;
}

/** 质询时可用的冲突材料：holder 发现的、涉及某对象的矛盾，每条给质询分加 conflictBonus。 */
export function conflictsAbout(ctx: Ctx, holder: NpcId, subject: string): Contradiction[] {
  return ctx.w.contradictions.filter((k) => k.holder === holder && k.subject === subject);
}

/** 追问：每条矛盾只追问一次。返回待追问的矛盾，由调用方生成追问台词。 */
export function nextQuestion(ctx: Ctx, holder: NpcId): Contradiction | undefined {
  return ctx.w.contradictions.find((k) => k.holder === holder && k.kind === "same_speaker" && !k.asked);
}
