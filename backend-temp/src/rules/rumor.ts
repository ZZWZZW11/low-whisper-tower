// 谣言与主张送达（规则书 9.x、7.5、7.6、8.1）。玩家当面说、NPC 转述、酒牌留言都走 deliverClaim。
import type { Ctx } from "../core/ctx.ts";
import { addClaim, addMemory } from "../core/log.ts";
import { getSusp, getTrust, nextId } from "../core/state.ts";
import type { Actor, Belief, Claim, ClaimKind, LocId, NpcId } from "../core/types.ts";
import { detectOnHear } from "./contradiction.ts";
import { effStrength, learn } from "./evidence.ts";
import { addPsyche } from "./psyche.ts";
import { addSusp } from "./suspicion.ts";

export interface NewClaim {
  kind: ClaimKind;
  subject: string;
  text: string;
  origin: Actor | "ANON";
  speaker: Actor;
  location: LocId;
  evidenceId?: string;
  eventId?: string;
  parentId?: string;
  hops?: number;
  isLie?: boolean;
  intensity?: number;
  topic?: string;
  prop?: string;
}

export function makeClaim(ctx: Ctx, c: NewClaim): Claim {
  const { w, cfg } = ctx;
  const data: Omit<Claim, "id"> = {
    kind: c.kind, subject: c.subject, text: c.text, origin: c.origin, speaker: c.speaker,
    hearers: [], day: w.day, slot: w.slot, location: c.location,
    hops: c.hops ?? 0, expiresDay: w.day + (cfg.p.rumor.ttlDays as number),
    isLie: c.isLie ?? false, intensity: c.intensity ?? 1, accused: c.subject,
  };
  if (c.evidenceId !== undefined) data.evidenceId = c.evidenceId;
  if (c.eventId !== undefined) data.eventId = c.eventId;
  if (c.parentId !== undefined) data.parentId = c.parentId;
  if (c.topic !== undefined) data.topic = c.topic;
  if (c.prop !== undefined) data.prop = c.prop;
  return addClaim(w, data);
}

export interface Delivery { hearer: NpcId; degree: number; delta: number }

/** Only attribute the source available at this hop. A board signature is not proof of authorship. */
export function retellWords(ctx: Ctx, teller: NpcId, claim: Claim): string {
  const quote = `『${claim.text}』`;
  if (ctx.w.board.some(message => message.claimId === claim.id)) return `酒牌上有这么一句：${quote}`;
  const speaker = claim.speaker === 'PLAYER' ? '那位修钟匠' : ctx.cfg.npcById[claim.speaker]?.name;
  if (!speaker || claim.origin === 'ANON' && !claim.parentId) return `有个说法是：${quote}`;
  if (claim.parentId || claim.hops > 0) return `${speaker}传来的说法是：${quote}`;
  const lead: Record<NpcId, string> = {
    N01: `照${speaker}本人的说法`, N02: `${speaker}的原话`,
    N03: `我只敢转述${speaker}那句话`, N04: `先说清楚啊，${speaker}当时是这么说的`,
    N05: `这话记在${speaker}账上`, N06: `……${speaker}说过`,
  };
  return `${lead[teller]}：${quote}`;
}

/** 信念更新：与旧信念差 >30 保持旧信念，否则取加权平均（9.6）。 */
function updateBelief(ctx: Ctx, h: NpcId, about: string, degree: number, basis: string): void {
  const { w } = ctx;
  const old = w.beliefs.find((b) => b.holder === h && b.about === about);
  if (!old) {
    const b: Belief = { id: nextId(w, "B"), holder: h, about, stance: degree >= 0.5 ? "信" : degree >= 0.25 ? "疑" : "否", degree, basis: [basis] };
    w.beliefs.push(b);
    return;
  }
  if (Math.abs(old.degree - degree) * 100 > 30) return;
  old.degree = (old.degree + degree) / 2;
  old.stance = old.degree >= 0.5 ? "信" : old.degree >= 0.25 ? "疑" : "否";
  old.basis.push(basis);
}

/**
 * 把主张送到在场听者。返回每位听者的实际怀疑变化。
 * credMult：当面 1.0，匿名 0.6，借声 1.1。weight：加入谈话时的发言权重，默认 1。
 */
export function deliverClaim(ctx: Ctx, claim: Claim, speaker: Actor, hearers: readonly NpcId[], credMult: number, weight = 1): Delivery[] {
  const { w, cfg } = ctx;
  const out: Delivery[] = [];
  const s = cfg.p.suspicion;
  for (const h of hearers) {
    if (h === speaker) continue;
    if (!claim.hearers.includes(h)) claim.hearers.push(h);
    addMemory(w, { holder: h, kind: "heard", text: claim.text, speaker, location: claim.location, claimId: claim.id });
    if (claim.origin === h) { out.push({ hearer: h, degree: 0, delta: 0 }); continue; } // 转回给来源者不再计分
    if (claim.subject === h) { addPsyche(ctx, h, cfg.p.psyche.targetedRumor); out.push({ hearer: h, degree: 0, delta: 0 }); continue; }
    // 匿名主张没有可信的说话人，信任取默认值；其余按听者对说话人的信任。
    const trust = claim.origin === "ANON" ? cfg.defaultTrust : getTrust(w, h, speaker);
    const hasEv = w.evidence.some((e) => e.knownBy.includes(h) && e.pointsTo === claim.subject && !e.exculpates && !e.destroyed);
    const contra = w.evidence.some((e) => e.knownBy.includes(h) && e.pointsTo === claim.subject && e.exculpates && !e.destroyed);
    const plaus = claim.kind === "accuse" ? (hasEv ? 1 : contra ? 0.5 : 0.8) : (claim.kind === "info" || claim.kind === "ask" ? 0.8 : contra ? 1 : 0.8);
    const degree = Math.min(1, (trust / 100) * credMult * plaus * weight);
    updateBelief(ctx, h, `${claim.kind}:${claim.subject}`, degree, claim.id);
    let delta = 0;
    const src = `claim:${claim.origin}:${claim.kind}:${claim.subject}`;
    if (claim.kind === "accuse") {
      delta += addSusp(ctx, h, claim.subject, Math.trunc((s.accuseBase as number) * (trust / 100) * credMult * claim.intensity * weight), src);
    } else if (claim.kind === "clarify") {
      delta += addSusp(ctx, h, claim.subject, Math.trunc((s.clarify as number) * (trust / 100) * credMult * weight));
    } else if (claim.kind === "alibi") {
      delta += addSusp(ctx, h, claim.subject, Math.trunc((s.alibi as number) * (trust / 100) * credMult * weight));
    }
    if (claim.evidenceId) {
      const ev = w.evidence.find((e) => e.id === claim.evidenceId);
      if (ev) {
        learn(ev, h, ctx);
        const v = Math.trunc(effStrength(ctx, ev, h, speaker) * credMult * weight);
        delta += addSusp(ctx, h, ev.pointsTo, ev.exculpates ? -v : v, ev.exculpates ? undefined : `ev:${ev.id}:${speaker}`);
      }
    }
    for (const f of detectOnHear(ctx, h, claim)) delta += f.dSusp;
    out.push({ hearer: h, degree, delta });
  }
  return out;
}

/** 9.4 按人设变形：恐惧高夸大，欲望高加价，愧疚高弱化。每次只改强度一项。 */
export function retellIntensity(ctx: Ctx, speaker: NpcId): number {
  const ps = ctx.w.npcs[speaker].psyche;
  if (ps.F >= 50) return 1.5;
  if (ps.D >= 60) return 1.3;
  if (ps.G >= 50) return 0.5;
  return 1;
}

/** 信息不对称时的对照：两名 NPC 对同一主张的相信程度。 */
export function beliefOf(ctx: Ctx, h: NpcId, about: string): number {
  return ctx.w.beliefs.find((b) => b.holder === h && b.about === about)?.degree ?? 0;
}

export function suspOf(ctx: Ctx, obs: Actor, t: string): number {
  return getSusp(ctx.w, obs, t);
}
