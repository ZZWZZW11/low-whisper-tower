// NPC 记忆库（规则书 7.6、7.7、15 块「角色的注意、记忆与信念」）。
// 写入只由规则层完成：开局种子、目击事件、听到的话、自己做的事。模型只读检索结果。
// 记忆里存的是「谁说了什么」，不是「什么是真的」，所以 NPC 可以被谎话骗到。
import type { Ctx } from "../core/ctx.ts";
import { addMemory } from "../core/log.ts";
import { slotIndex } from "../core/types.ts";
import type { Memory, NpcId } from "../core/types.ts";
import { NPC_IDS } from "../core/types.ts";

/** 开局种子：人设之外，库里只有统一背景、自己的秘密、自己知道的别人的秘密、初始信念。 */
export function seedMemories(ctx: Ctx): void {
  const { cfg } = ctx;
  const m = cfg.p.memory;
  for (const id of NPC_IDS) {
    const put = (text: string, importance: number) =>
      addMemory(ctx.w, { holder: id, kind: "seed", text, speaker: id, location: "L1", importance });
    for (const line of cfg.content.background) put(line, m.seedBackground);
    const all = cfg.initialBeliefs["all"];
    if (all) put(`我相信：${all}。`, m.seedBelief);
    const mine = cfg.initialBeliefs[id];
    if (mine) put(`我相信：${mine}。`, m.seedBelief);
    const self = cfg.npcById[id]!;
    put(`我的秘密：${self.secret.text}。`, m.seedOwnSecret);
    for (const other of cfg.npcs) {
      if (other.id !== id && other.secret.knownBy.includes(id)) put(`我知道${other.name}的秘密：${other.secret.text}。`, m.seedKnownSecret);
    }
  }
}

export interface Topic {
  /** 玩家刚说的话，或当前议题。 */
  text?: string;
  /** 在场或相关的人。 */
  people?: readonly string[];
}

const num = (id: string): number => Number(id.slice(1));

/**
 * 检索：分数 = 重要度 + 新近度 + 话题相关度。
 * 新近度每过一段减 recencyStep，最高 recencyMax。相关度：记忆文本含话题里的人名、编号，每个 +relevance，封顶 relevanceCap。
 * 取前 topK 条，按写入顺序返回。同分取较新者。
 */
export function retrieve(ctx: Ctx, id: NpcId, topic: Topic = {}, limit?: number): Memory[] {
  const { w, cfg } = ctx;
  const mp = cfg.p.memory;
  const now = slotIndex(w.day, w.slot);
  const keys = new Set<string>();
  for (const p of topic.people ?? []) {
    keys.add(p);
    if (p === "PLAYER") { keys.add("零"); keys.add("外乡"); continue; }
    const nm = cfg.npcById[p]?.name;
    if (nm) keys.add(nm);
  }
  const text = topic.text ?? "";
  for (const n of cfg.npcs) if (text.includes(n.name) || text.includes(n.id)) { keys.add(n.id); keys.add(n.name); }
  for (const ref of text.match(/[VCE]\d{3}/g) ?? []) keys.add(ref);
  const scored = w.memories.filter((m) => m.holder === id).map((m) => {
    const age = Math.max(0, now - slotIndex(m.day, m.slot));
    const recency = Math.max(0, mp.recencyMax - age * mp.recencyStep);
    let rel = 0;
    for (const k of keys) if (m.text.includes(k) || m.refId === k || m.claimId === k) rel += mp.relevance;
    return { m, s: m.importance + recency + Math.min(rel, mp.relevanceCap) };
  });
  scored.sort((a, b) => b.s - a.s || num(b.m.id) - num(a.m.id));
  return scored.slice(0, limit ?? mp.topK).map((x) => x.m).sort((a, b) => num(a.id) - num(b.id));
}
