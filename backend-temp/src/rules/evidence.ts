// 证据（规则书 8.3–8.8）。强度：物证 20、人证 12、传闻 5。有效强度 = 强度 × 信任÷100。
import type { Ctx } from "../core/ctx.ts";
import { addEvidence } from "../core/log.ts";
import { getSusp, getTrust } from "../core/state.ts";
import type { Actor, Evidence, EvidenceKind, LocId, NpcId } from "../core/types.ts";
import { conflictsAbout, detectOnEvidence } from "./contradiction.ts";
import { addSusp } from "./suspicion.ts";

export function baseStrength(ctx: Ctx, kind: EvidenceKind): number {
  return ctx.cfg.p.evidence[kind] as number;
}

export interface NewEvidence {
  kind: EvidenceKind;
  text: string;
  pointsTo: string;
  origin: Actor | "ANON";
  foundBy: Actor;
  location: LocId;
  knownBy?: Actor[];
  eventId?: string;
  forged?: boolean;
  exculpates?: boolean;
  clueId?: string;
  topic?: string;
  refutes?: string[];
  strength?: number;
}

export function newEvidence(ctx: Ctx, o: NewEvidence): Evidence {
  const known = new Set<Actor>(o.knownBy ?? []);
  known.add(o.foundBy);
  const data: Omit<Evidence, "id"> = {
    kind: o.kind, text: o.text, pointsTo: o.pointsTo, origin: o.origin, foundBy: o.foundBy,
    day: ctx.w.day, slot: ctx.w.slot, location: o.location,
    knownBy: [...known], forged: o.forged ?? false, destroyed: false,
  };
  if (o.eventId !== undefined) data.eventId = o.eventId;
  if (o.exculpates) data.exculpates = true;
  if (o.clueId !== undefined) data.clueId = o.clueId;
  if (o.topic !== undefined) data.topic = o.topic;
  if (o.refutes !== undefined) data.refutes = o.refutes;
  if (o.strength !== undefined) data.strength = o.strength;
  const ev = addEvidence(ctx.w, data);
  for (const k of known) if (k !== "PLAYER") detectOnEvidence(ctx, k, ev);
  return ev;
}

/**
 * 观察者眼里一条证据的有效强度。
 * 观察者亲自获得的证据（foundBy 是本人）系数 1.0；否则取对「出示者」的信任÷100。
 */
export function effStrength(ctx: Ctx, ev: Evidence, observer: Actor, presenter?: Actor): number {
  const base = ev.strength ?? baseStrength(ctx, ev.kind);
  if (ev.foundBy === observer) return base;
  const src = presenter ?? (ev.foundBy !== "PLAYER" ? ev.foundBy : "PLAYER");
  return (base * getTrust(ctx.w, observer, src)) / 100;
}

export function knows(ev: Evidence, who: Actor): boolean {
  return ev.knownBy.includes(who) && !ev.destroyed;
}

export function learn(ev: Evidence, who: Actor, ctx?: Ctx): void {
  if (ev.knownBy.includes(who)) return;
  ev.knownBy.push(who);
  if (ctx && who !== "PLAYER") detectOnEvidence(ctx, who, ev);
}

/** 观察者掌握的、指向某对象的证据（不含开脱类）。 */
export function evidenceAgainst(ctx: Ctx, who: Actor, target: string): Evidence[] {
  return ctx.w.evidence.filter((e) => knows(e, who) && e.pointsTo === target && !e.exculpates);
}

export function evidenceFor(ctx: Ctx, who: Actor, target: string): Evidence[] {
  return ctx.w.evidence.filter((e) => knows(e, who) && e.pointsTo === target && e.exculpates);
}

/** 指认资格：≥1 件物证，或 ≥2 条独立人证（来源不同）。 */
export function canAccuseWith(ctx: Ctx, who: Actor, target: string): boolean {
  const list = evidenceAgainst(ctx, who, target);
  if (list.some((e) => e.kind === "physical")) return true;
  const origins = new Set(list.filter((e) => e.kind === "witness").map((e) => `${e.origin}`));
  return origins.size >= 2;
}

/**
 * 公开出示证据：听者对被指向者怀疑 + 证据强度 × 对出示者的信任÷100，按证据编号去重。
 * 返回每个听者的实际增量，便于记录。
 */
export function presentEvidence(ctx: Ctx, presenter: Actor, ev: Evidence, hearers: readonly NpcId[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const h of hearers) {
    if (h === presenter || h === ev.pointsTo) continue;
    learn(ev, h, ctx);
    const v = Math.trunc(effStrength(ctx, ev, h, presenter));
    const sign = ev.exculpates ? -1 : 1;
    out[h] = addSusp(ctx, h, ev.pointsTo, sign * v, sign > 0 ? `ev:${ev.id}:${presenter}` : undefined);
  }
  return out;
}

export interface Interrogation {
  score: number;
  defense: number;
  diff: number;
  verdict: "win" | "lose" | "draw";
  delta: number;
}

/** 8.7 质询判定。质询分 = Σ 有效强度 + 怀疑÷2；辩护分 = 开脱证据的有效强度。 */
export function interrogationScore(ctx: Ctx, q: NpcId, target: string): Interrogation {
  const p = ctx.cfg.p.interrogation;
  let score = 0;
  for (const e of evidenceAgainst(ctx, q, target)) score += effStrength(ctx, e, q);
  score += Math.trunc(getSusp(ctx.w, q, target) / 2);
  score += conflictsAbout(ctx, q, target).length * (p.conflictBonus as number);
  let defense = 0;
  for (const e of evidenceFor(ctx, q, target)) defense += effStrength(ctx, e, q);
  const diff = score - defense;
  const margin = p.margin as number;
  if (diff > margin) return { score, defense, diff, verdict: "win", delta: p.win as number };
  if (diff < -margin) return { score, defense, diff, verdict: "lose", delta: p.lose as number };
  return { score, defense, diff, verdict: "draw", delta: p.draw as number };
}
