// 心声气泡（规则书 第 6 块）。每条 8–14 字，只取自该 NPC 当前的信念和情绪，可以猜错。
import type { Ctx } from "../core/ctx.ts";
import { moodOf } from "../rules/psyche.ts";
import type { Mood, NpcId } from "../core/types.ts";

export interface Bubble {
  npc: NpcId;
  mood: Mood;
  /** 距离决定显示多少：full 完整短句、keyword 关键词、icon 只有图标。 */
  detail: "full" | "keyword" | "icon";
  text: string;
}

const KEY_SECRET_HINT: Record<NpcId, string> = { N01: "账本", N02: "放人", N03: "封签", N04: "睡着", N05: "消息", N06: "钥匙" };

/** 生成一条气泡文字。「惧、愧」且对象是自己的秘密时，用 secretBubbles 里的原句（有可能泄露线索）。 */
export function bubbleText(ctx: Ctx, id: NpcId): { mood: Mood; text: string } {
  const { cfg, w } = ctx;
  const m = moodOf(ctx, id);
  const sec = cfg.content.secretBubbles[id];
  const n = w.npcs[id];
  // 秘密在心里压着的时候才漏：愧疚或恐惧高，或者自己的秘密被点过
  const leaking = sec && (n.psyche.G >= 50 || n.psyche.F >= 50 || (w.flags[`threat:${id}`] as number | undefined) === w.day);
  if (leaking && (m.mood === "愧" || m.mood === "惧")) return { mood: m.mood, text: sec };
  const list = cfg.content.bubbles[m.mood] ?? cfg.content.bubbles["静"]!;
  const raw = list[(w.tick + id.charCodeAt(2)) % list.length]!;
  const about = m.about && m.about !== "PLAYER" ? cfg.npcById[m.about]?.name ?? "" : m.about === "PLAYER" ? "外乡人" : "";
  return { mood: m.mood, text: raw.replaceAll("{x}", about || "那人") };
}

/** 6.3：≤2 格完整，3–5 格关键词，更远只显示图标。 */
export function bubbleAt(ctx: Ctx, id: NpcId, dist: number): Bubble {
  const b = bubbleText(ctx, id);
  if (dist <= 2) return { npc: id, mood: b.mood, detail: "full", text: b.text };
  if (dist <= 5) {
    const kw = KEY_SECRET_HINT[id];
    const found = b.text.includes(kw) ? kw : b.text.replace(/…/g, " ").trim().split(/\s+/)[0] ?? "";
    return { npc: id, mood: b.mood, detail: "keyword", text: `…${found}…` };
  }
  return { npc: id, mood: b.mood, detail: "icon", text: "" };
}
