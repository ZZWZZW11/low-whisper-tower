// 给 agent 的上下文：只含该角色自己知道的东西，不含世界真值，也不含别人的私有数值。
import type { ModelRequest, NpcContext, Candidate } from "../../agent/types.ts";
import type { Ctx } from "../core/ctx.ts";
import { getSusp } from "../core/state.ts";
import type { NpcId } from "../core/types.ts";
import { NPC_IDS } from "../core/types.ts";
import { retrieve } from "../rules/memory.ts";
import { moodOf } from "../rules/psyche.ts";

export function buildNpcContext(ctx: Ctx, id: NpcId, topicText?: string): NpcContext {
  const { w, cfg } = ctx;
  const c = cfg.npcById[id]!;
  const susp: Record<string, number> = {};
  for (const t of [...NPC_IDS, "PLAYER"] as string[]) {
    if (t === id || (t !== "PLAYER" && !w.npcs[t as NpcId].alive)) continue;
    const s = getSusp(w, id, t);
    if (s >= 30) susp[t] = s;
  }
  const ev = w.evidence.filter((e) => e.knownBy.includes(id) && !e.destroyed)
    .map((e) => ({ id: e.id, kind: e.kind, text: e.text, pointsTo: e.pointsTo }));
  const present = NPC_IDS.filter((o) => o !== id && w.npcs[o].alive && w.npcs[o].location === w.npcs[id].location);
  const actors = w.player.location === w.npcs[id].location ? [...present, "PLAYER" as const] : present;
  const mem = retrieve(ctx, id, { people: actors, ...(topicText !== undefined ? { text: topicText } : {}) })
    .map((m) => ({ id: m.id, kind: m.kind, text: m.text, speaker: m.speaker as string, day: m.day, slot: m.slot }));
  return {
    npc: { id, name: c.name, title: c.title, style: c.style, goal: c.goal, stance: c.stance, weakness: c.weakness },
    time: { day: w.day, slot: w.slot },
    location: w.npcs[id].location ?? "L1",
    present: actors,
    psyche: { ...w.npcs[id].psyche },
    mood: moodOf(ctx, id).mood,
    suspicion: susp,
    memories: mem,
    evidence: ev,
  };
}

/** 该角色合法引用的编号：自己持有的证据、自己记忆里的主张。 */
export function knownRefs(ctx: Ctx, id: NpcId): Set<string> {
  const s = new Set<string>();
  for (const e of ctx.w.evidence) if (e.knownBy.includes(id)) s.add(e.id);
  for (const c of ctx.w.claims) if (c.hearers.includes(id) || c.speaker === id) s.add(c.id);
  for (const m of ctx.w.memories) if (m.holder === id) s.add(m.id);
  return s;
}

let seq = 0;
export function makeRequest(ctx: Ctx, id: NpcId, task: ModelRequest["task"], extra: Partial<ModelRequest> & { candidates?: Candidate[] } = {}): ModelRequest {
  const p = ctx.cfg.p;
  seq += 1;
  return {
    task, ctx: buildNpcContext(ctx, id, extra.playerSaid), candidates: extra.candidates ?? [],
    ...(extra.playerSaid !== undefined ? { playerSaid: extra.playerSaid } : {}),
    ...(extra.intent !== undefined ? { intent: extra.intent } : {}),
    ...(extra.reply !== undefined ? { reply: extra.reply } : {}),
    limits: { maxSentences: 2, maxCharsPerSentence: 40, bubbleMin: p.whisper.minLen, bubbleMax: p.whisper.maxLen },
    requestId: `R${ctx.w.day}${ctx.w.slot[0]}-${id}-${task}-${seq}`,
  };
}
