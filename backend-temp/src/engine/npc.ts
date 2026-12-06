// NPC 后台行为（规则书 4.5、第 17 块）。候选由规则层生成，agent 只在候选里选，规则层再校验并执行。
import { runAgent } from "../../agent/index.ts";
import type { AgentRuntime } from "../../agent/index.ts";
import type { Candidate } from "../../agent/types.ts";
import type { Ctx } from "../core/ctx.ts";
import { addEvent, addMemory } from "../core/log.ts";
import { getSusp, getTrust } from "../core/state.ts";
import type { Claim, LocId, NpcId, PlanItem } from "../core/types.ts";
import { NPC_IDS } from "../core/types.ts";
import { evidenceAgainst, learn, newEvidence } from "../rules/evidence.ts";
import { deliverClaim, makeClaim, retellIntensity, retellWords } from "../rules/rumor.ts";
import { addSusp, questionThreshold } from "../rules/suspicion.ts";
import { knownRefs, makeRequest } from "./context.ts";

const DESTROYERS: Record<string, NpcId[]> = { K01: ["N03"], K07: ["N03"], K06: ["N06"] };

/** 某 NPC 可转述的主张：自己听过、未过期、跳数未满、不是自己的来源。 */
function retellable(ctx: Ctx, id: NpcId): Claim[] {
  const { w, cfg } = ctx;
  const r = cfg.p.rumor;
  return w.claims.filter((c) => c.hearers.includes(id) && c.expiresDay >= w.day && c.hops < r.maxHopsPerRumor && c.origin !== id && c.speaker !== id && c.kind !== "ask");
}

export function candidatesFor(ctx: Ctx, id: NpcId): Candidate[] {
  const { w, cfg } = ctx;
  const n = w.npcs[id];
  const loc = n.location as LocId;
  const out: Candidate[] = [{ id: "STAY", action: "STAY", label: "照常待着", priority: 1 }];
  const pref = cfg.npcById[id]!.preferredBehavior;
  const others = NPC_IDS.filter((o) => o !== id && w.npcs[o].alive && w.npcs[o].location === loc);
  // B01 转述
  if (n.retoldThisSlot < cfg.p.rumor.perNpcPerSlot) {
    for (const c of retellable(ctx, id)) {
      const conf = (w.beliefs.find((b) => b.holder === id && b.about === `${c.kind}:${c.subject}`)?.degree ?? 0.5);
      if (n.psyche.P >= cfg.p.psyche.tightLipped && conf < 0.5) continue;
      for (const l of others) {
        if (l === c.origin) continue;
        if (getTrust(w, id, l) < cfg.p.rumor.retellTrust) continue;
        const relevant = c.subject === l || getSusp(w, id, c.subject) >= 30 || pref.includes("B01");
        if (!relevant) continue;
        out.push({ id: `B01:${c.id}:${l}`, action: "B01", target: l, label: `把「${c.text}」告诉${cfg.npcById[l]?.name}`, priority: pref.includes("B01") ? 7 : 5 });
      }
    }
  }
  // B02 查证：这里有指向自己怀疑对象的线索
  const th = questionThreshold(ctx, id);
  for (const k of cfg.content.clues) {
    if (k.loc !== loc || k.kind === "info" || w.clueState[k.id] === "destroyed") continue;
    if (!k.pointsTo || k.pointsTo === id || !NPC_IDS.includes(k.pointsTo as NpcId)) continue;
    if (k.needAbsent && w.npcs[k.needAbsent].alive && w.npcs[k.needAbsent].location === loc) continue;
    if (!w.npcs[k.pointsTo as NpcId].alive) continue;
    if (getSusp(w, id, k.pointsTo) < th) continue;
    // 只有自己亲自查过才不再查。听别人转述的不算，质询时亲自获得的证据信任系数才是 1.0（8.7）。
    if (w.evidence.some((e) => e.clueId === k.id && e.foundBy === id)) continue;
    out.push({ id: `B02:${k.id}`, action: "B02", target: k.pointsTo, label: `查证 ${k.text}`, priority: pref.includes("B02") ? 9 : 6 });
  }
  // B06 销毁：线索指向自己，且已有人怀疑或玩家已翻出
  for (const k of cfg.content.clues) {
    if (k.loc !== loc || w.clueState[k.id] === "destroyed") continue;
    if (!(DESTROYERS[k.id] ?? []).includes(id)) continue;
    const watched = NPC_IDS.some((o) => o !== id && getSusp(w, o, id) >= 30) || w.clueState[k.id] === "found";
    if (watched && others.length === 0) out.push({ id: `B06:${k.id}`, action: "B06", target: k.id, label: `销毁 ${k.text}`, priority: 8 });
  }
  return out;
}

/** 本段开始：为每名 NPC 选行为。每地点只有前 perLocationModelCalls 名走 agent，其余按优先级保底。 */
export async function planBehaviors(ctx: Ctx, rt: AgentRuntime): Promise<void> {
  const { w, cfg } = ctx;
  const calls: Record<string, number> = {};
  const plan: Record<string, PlanItem> = {};
  for (const id of NPC_IDS) {
    const n = w.npcs[id];
    const prev = w.npcPlan[id];
    if (!n.alive || n.fled || !n.location || !prev) continue;
    const cands = candidatesFor(ctx, id);
    const loc = n.location;
    let chosen = [...cands].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))[0]!;
    let source: PlanItem["source"] = "rule";
    if (cands.length > 1 && (calls[loc] ?? 0) < cfg.p.budget.perLocationModelCalls) {
      calls[loc] = (calls[loc] ?? 0) + 1;
      const req = makeRequest(ctx, id, "decide", { candidates: cands });
      const out = await runAgent(rt, req, knownRefs(ctx, id));
      w.adopted.push({ tick: w.tick, kind: "decide", npc: id, output: out });
      const pick = cands.find((c) => c.id === out.output.intent);
      if (pick) { chosen = pick; source = out.source; }
    }
    const [behavior = "STAY", ref, extra] = chosen.id.split(":");
    const item: PlanItem = { loc, behavior, reason: prev.reason, source };
    if (chosen.target !== undefined) item.target = chosen.target;
    if (behavior === "B01" && ref) { item.claimId = ref; if (extra) item.target = extra; }
    if (behavior === "B02" || behavior === "B06") item.claimId = ref ?? "";
    plan[id] = item;
  }
  Object.assign(w.npcPlan, plan);
}

/** 本段后台：执行各 NPC 的计划，规则层逐项校验后写事件。 */
export function resolveBehaviors(ctx: Ctx): void {
  const { w, cfg, rng } = ctx;
  // 行动顺序：急迫度从高到低，同分编号小者先。这里用计划优先级近似。
  const order = [...NPC_IDS].filter((i) => w.npcs[i].alive && !w.npcs[i].fled).sort((a, b) => a.localeCompare(b));
  for (const id of order) {
    const p = w.npcPlan[id];
    if (!p || p.behavior === "STAY") continue;
    const n = w.npcs[id];
    if (!n.alive || n.location !== p.loc) continue;
    if (p.behavior === "B01" && p.claimId && p.target) {
      const c = w.claims.find((x) => x.id === p.claimId);
      const listener = p.target as NpcId;
      if (!c || !w.npcs[listener].alive || w.npcs[listener].location !== p.loc || n.retoldThisSlot >= cfg.p.rumor.perNpcPerSlot) continue;
      const words = retellWords(ctx, id, c);
      const child = makeClaim(ctx, { kind: c.kind, subject: c.subject, text: words, origin: c.origin, speaker: id, location: p.loc, parentId: c.id, hops: c.hops + 1, intensity: retellIntensity(ctx, id), isLie: false, ...(c.evidenceId ? { evidenceId: c.evidenceId } : {}) });
      deliverClaim(ctx, child, id, [listener], 1);
      addMemory(w, { holder: id, kind: "told", text: words, speaker: id, location: p.loc, claimId: child.id });
      n.retoldThisSlot += 1;
      addEvent(w, { kind: "retell", actor: id, target: listener, location: p.loc, text: `${cfg.npcById[id]?.name}向${cfg.npcById[listener]?.name}转述`, visibility: "present", knownBy: [id, listener], data: { claim: child.id, parent: c.id } });
    } else if (p.behavior === "B02" && p.claimId) {
      const k = cfg.content.clues.find((x) => x.id === p.claimId);
      if (!k || w.clueState[k.id] === "destroyed") continue;
      // 亲自查证：生成一份以自己为获得者的证据记录。同一线索玩家找到的那份不动。
      const own = newEvidence(ctx, { kind: k.kind as "physical" | "witness" | "hearsay", text: k.text, pointsTo: k.pointsTo, origin: id, foundBy: id, location: p.loc, clueId: k.id, ...(k.topic ? { topic: k.topic } : {}), ...(k.refutes ? { refutes: k.refutes } : {}) });
      const ev = own;
      // 亲自获得的证据，信任系数 1.0，怀疑增加整份强度（19.1 D2 上午：物证 +20）
      const gain = cfg.p.evidence[ev.kind] as number;
      addSusp(ctx, id, k.pointsTo, gain, `clue:${k.id}:${id}`);
      addEvent(w, { kind: "investigate", actor: id, target: k.pointsTo, location: p.loc, text: `${cfg.npcById[id]?.name}查证：${k.text}`, visibility: "private", knownBy: [id], data: { evidence: ev.id } });
    } else if (p.behavior === "B06" && p.claimId) {
      const k = cfg.content.clues.find((x) => x.id === p.claimId);
      if (!k || w.clueState[k.id] === "destroyed") continue;
      if (rng.chance(cfg.p.forge.destroyRate as number)) {
        w.clueState[k.id] = "destroyed";
        for (const e of w.evidence) if (e.clueId === k.id) e.destroyed = true;
        addEvent(w, { kind: "destroy", actor: id, location: p.loc, text: `${cfg.npcById[id]?.name}销毁了：${k.text}`, visibility: "private", knownBy: [id] });
      }
    }
  }
}
