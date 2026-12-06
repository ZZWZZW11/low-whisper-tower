// 集会流程（规则书 集会 1–5）。分两步：openAssembly 跑到 NPC 投完，等玩家表态；closeAssembly 落地裁决。
import type { Ctx } from "../core/ctx.ts";
import { addEvent } from "../core/log.ts";
import { aliveNpcs, getSusp } from "../core/state.ts";
import type { Actor, NpcId, PendingVote } from "../core/types.ts";
import { NPC_IDS } from "../core/types.ts";
import { canAccuseWith, evidenceAgainst, interrogationScore, presentEvidence } from "../rules/evidence.ts";
import { addPsyche } from "../rules/psyche.ts";
import { addSusp, questionThreshold } from "../rules/suspicion.ts";
import { applyVerdict, computeNpcVotes, dismissWithoutMayor, finalizeVote } from "../rules/vote.ts";
import { current } from './social.ts';

export function isAssemblyDay(ctx: Ctx): boolean {
  return ctx.cfg.world.assemblyDays.includes(ctx.w.day) && ctx.w.slot === "evening";
}

/** 主持顺序：沈砚庭 → 贺铁 → 柳三娘。 */
export function hostOf(ctx: Ctx): NpcId | null {
  for (const id of ctx.cfg.p.assembly.hostOrder as NpcId[]) if (ctx.w.npcs[id].alive && !ctx.w.npcs[id].fled) return id;
  return null;
}

/** 晨钟：决定出席。镇长在世必到。 */
export function planAssembly(ctx: Ctx): void {
  const { w, cfg, rng } = ctx;
  const a = cfg.p.assembly;
  const attending: NpcId[] = [];
  const absent: NpcId[] = [];
  for (const id of aliveNpcs(w)) {
    if (id === "N01") { attending.push(id); continue; }
    const chance = (a.attendChance as number) - (w.npcs[id].psyche.F >= a.attendFearAt ? (a.attendFearPenalty as number) : 0);
    (rng.chance(chance) ? attending : absent).push(id);
  }
  w.assemblyPlan = { day: w.day, attending, absent, host: hostOf(ctx) };
}

export interface AssemblyOutcome {
  needPlayerVote: PendingVote | null;
  log: string[];
}

/** 有效人数：≥ 存活一半（向上取整，至少 3）。 */
function quorum(ctx: Ctx): number {
  return Math.max(ctx.cfg.p.assembly.minPresentAbsolute as number, Math.ceil(aliveNpcs(ctx.w).length * (ctx.cfg.p.assembly.minPresentRatio as number)));
}

/** 提出指认：怀疑 ≥70，满足证据资格，每场最多 2 个。 */
function accusations(ctx: Ctx, attendees: readonly NpcId[]): { accuser: Actor; accused: Actor; evidence: string[] }[] {
  const { w, cfg } = ctx;
  const th = cfg.p.thresholds.accuse as number;
  const cand: { accuser: Actor; accused: Actor; s: number; evidence: string[] }[] = [];
  for (const acc of attendees) {
    for (const t of [...NPC_IDS, "PLAYER"] as string[]) {
      if (t === acc || (t !== "PLAYER" && !w.npcs[t as NpcId].alive)) continue;
      const s = getSusp(w, acc, t);
      if(current(ctx,acc,'withhold',t as Actor)) continue;
      if (s < th) continue;
      if (!canAccuseWith(ctx, acc, t)) continue;
      cand.push({ accuser: acc, accused: t as Actor, s, evidence: evidenceAgainst(ctx, acc, t).map((e) => e.id) });
    }
  }
  cand.sort((a, b) => b.s - a.s || String(a.accuser).localeCompare(String(b.accuser)));
  const seen = new Set<string>();
  const out: typeof cand = [];
  for (const c of cand) {
    if (seen.has(String(c.accused))) continue;
    seen.add(String(c.accused));
    out.push(c);
    if (out.length >= (cfg.p.assembly.maxAccusations as number)) break;
  }
  return out;
}

/** 跑集会到玩家表态为止。玩家不在场时直接结案。 */
export function openAssembly(ctx: Ctx): AssemblyOutcome {
  const { w, cfg } = ctx;
  const log: string[] = [];
  const plan = w.assemblyPlan;
  if (!plan || plan.day !== w.day) return { needPlayerVote: null, log };
  const loc = cfg.world.assemblyLocation;
  const attendees = plan.attending.filter((i) => w.npcs[i].alive && !w.npcs[i].fled);
  w.assembly = { day: w.day, announced: true, agenda: [], accusations: [], attendees: [...attendees, ...(w.playerAtAssembly ? ["PLAYER" as const] : [])], absent: plan.absent, results: [] };
  for (const obs of attendees) for (const ab of plan.absent) addSusp(ctx, obs, ab, cfg.p.assembly.absentSuspicion as number);
  addEvent(w, { kind: "assembly_open", actor: plan.host ?? "SYSTEM", location: loc, text: `集会开始，主持：${plan.host ?? "无"}，出席 ${attendees.length} 人`, visibility: "public", knownBy: [...attendees] });
  // 有效人数把到场的玩家算进去（decisions.md 第 15 条）
  const headcount = attendees.length + (w.playerAtAssembly ? 1 : 0);
  if (headcount < quorum(ctx)) {
    for (const obs of attendees) addSusp(ctx, obs, plan.host ?? obs, cfg.p.assembly.shortHeadcountSuspicion as number);
    log.push(`人数不足（${headcount}/${quorum(ctx)}），顺延`);
    return { needPlayerVote: null, log };
  }
  const list = accusations(ctx, attendees);
  w.assembly.accusations = list.map((x) => ({ accuser: x.accuser, accused: x.accused, evidenceIds: x.evidence }));
  if (list.length === 0) { log.push("无人达到指认条件，不开表决"); interrogateOnly(ctx, attendees, log); return { needPlayerVote: null, log }; }
  const first = list[0]!;
  // 指认、出示、质询
  w.accusedPairs[`${first.accuser}>${first.accused}`] = true;
  for (const o of attendees) if (o !== first.accused) w.accusedPairs[`${o}>${first.accused}`] = true;
  const accName = first.accuser === "PLAYER" ? "玩家" : cfg.npcById[first.accuser]?.name;
  const tgtName = first.accused === "PLAYER" ? "外乡修钟匠" : cfg.npcById[first.accused]?.name;
  log.push(`${accName} 指认 ${tgtName}`);
  const evs = w.evidence.filter((e) => first.evidence.includes(e.id));
  const strongest = [...evs].sort((a, b) => (a.kind === "physical" ? -1 : 1) - (b.kind === "physical" ? -1 : 1))[0];
  if (strongest && first.accuser !== "PLAYER") presentEvidence(ctx, first.accuser, strongest, attendees);
  if (first.accuser !== "PLAYER" && first.accused !== "PLAYER") {
    const q = interrogationScore(ctx, first.accuser as NpcId, first.accused);
    log.push(`质询：分 ${q.score.toFixed(0)} 辩护 ${q.defense.toFixed(0)} → ${q.verdict}`);
    for (const o of attendees) if (o !== first.accused) addSusp(ctx, o, first.accused, q.delta);
    addPsyche(ctx, first.accused as NpcId, cfg.p.psyche.accused);
  }
  // 玩家目睹指控：余音 +1（每段最多 1）
  if (w.playerAtAssembly) w.player.echo = Math.min(cfg.p.player.echoMax, w.player.echo + (cfg.p.player.echoOnWitnessAccuse as number));
  const pv = computeNpcVotes(ctx, first.accused, first.accuser, attendees, first.evidence);
  w.assembly.pending = pv;
  return { needPlayerVote: pv, log };
}

function interrogateOnly(ctx: Ctx, attendees: readonly NpcId[], log: string[]): void {
  const { w, cfg } = ctx;
  const max = cfg.p.assembly.maxInterrogations as number;
  let n = 0;
  for (const q of attendees) {
    if (n >= max) break;
    for (const t of aliveNpcs(w)) {
      if (t === q || !attendees.includes(t)) continue;
      if (getSusp(w, q, t) < questionThreshold(ctx, q) || evidenceAgainst(ctx, q, t).length === 0) continue;
      const r = interrogationScore(ctx, q, t);
      for (const o of attendees) if (o !== t) addSusp(ctx, o, t, r.delta);
      log.push(`${cfg.npcById[q]?.name} 质询 ${cfg.npcById[t]?.name}：${r.verdict}`);
      n++;
      break;
    }
  }
}

/** 玩家表态后落地。choice 为 null 表示玩家不在场。 */
export function closeAssembly(ctx: Ctx, choice: "赞成" | "反对" | "弃权" | null): string[] {
  const { w } = ctx;
  const pv = w.assembly?.pending;
  if (!pv) return [];
  let v = finalizeVote(ctx, pv, choice);
  // 平票由镇长裁决；镇长缺席则驳回，被指认者怀疑 −10（集会 4）。不平票按 60% 线走。
  const tie = v.total > 0 && v.yes * 2 === v.total;
  const present = (w.assembly?.attendees ?? []).filter((a): a is NpcId => a !== "PLAYER");
  if (tie && !present.includes("N01")) v = dismissWithoutMayor(ctx, pv.accused, pv.accuser, present);
  applyVerdict(ctx, v);
  delete w.assembly!.pending;
  return [`裁决：${v.kind}（赞成 ${v.yes}/${v.total}，${(v.ratio * 100).toFixed(0)}%）`];
}
