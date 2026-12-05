// 对话回应计划（试玩反馈：NPC 回话说一半、没有有效信息，玩家也分不清他是在说实话还是在糊弄）。
// 规则层在这里定好「这一轮他怎么回应、必须说出什么」，agent 只负责措辞；guard 再校验台词有没有把话说完整、有没有泄露不该说的。
import type { SpeakPlan } from "../../agent/types.ts";
import type { Ctx } from "../core/ctx.ts";
import { getSusp } from "../core/state.ts";
import type { NpcId } from "../core/types.ts";
import { retrieve } from "../rules/memory.ts";
import type { DialogueKind } from "./dialogue.ts";

export interface ReplyPlan {
  plan: SpeakPlan;
  /** 给玩家看的状态：说实话 / 在撒谎 / 不想搭理你 / 如实转述 / 不清楚 / 回应。 */
  tag: string;
}

export interface ReplyInput {
  kind: DialogueKind;
  text: string;
  /** 玩家这句话在追问秘密（含「秘密、真相、实话、那晚、钥匙」）。 */
  asks: boolean;
  /** 这一轮（或之前）已经交代了秘密。 */
  revealed: boolean;
  /** 这一轮给了掩饰说法。 */
  coverGiven: boolean;
  subject?: string;
}

/** 一句台词最长字数。超过就不当作「一句话能说完的信息」。 */
const MAX_INFO_CHARS = 70;

export function planReply(ctx: Ctx, id: NpcId, o: ReplyInput): ReplyPlan {
  const { cfg, w } = ctx;
  const c = cfg.content;
  const sc = c.secretClaims[id];
  const cv = c.cover[id];
  const secretKeys = sc?.keys ?? [];
  const name = (x: string): string => cfg.npcById[x]?.name ?? x;

  if (o.revealed && sc) return { plan: { stance: "reveal", say: sc.say, mustInclude: sc.keys, forbid: [] }, tag: "说实话" };
  if (o.coverGiven && cv) return { plan: { stance: "cover", say: cv.text, mustInclude: cv.keys, forbid: secretKeys }, tag: "在撒谎" };

  const evade = (): ReplyPlan => ({ plan: { stance: "evade", say: c.evade[id] ?? "我不想说这个。", mustInclude: [], forbid: secretKeys }, tag: "不想搭理你" });
  if (o.kind === "threat") return evade();
  if (o.asks) return evade();

  const fixed = c.replies[o.kind];
  if (fixed) return { plan: { stance: "plain", say: fixed, mustInclude: [], forbid: secretKeys }, tag: "回应" };

  // ask / probe / free 的普通回答。对玩家戒心太重时不接话。
  if (getSusp(w, id, "PLAYER") >= (cfg.p.dialogue.stonewallSuspicion as number)) return evade();

  const people = o.subject ? [o.subject] : [];
  const mems = retrieve(ctx, id, { text: o.text, people }, 12).filter((m) => (m.kind === "saw" || m.kind === "heard") && m.speaker !== "PLAYER" && m.speaker !== id);
  for (const m of [...mems].reverse()) {
    const line = m.kind === "saw" ? `我亲眼看到：${m.text}` : m.speaker === "ANON" ? `酒牌上有人写：${m.text}` : `${name(String(m.speaker))}跟我说过：${m.text}`;
    if ([...line].length > MAX_INFO_CHARS || secretKeys.some((k) => line.includes(k))) continue;
    return { plan: { stance: "plain", say: line, mustInclude: [], forbid: secretKeys }, tag: "如实转述" };
  }
  return { plan: { stance: "plain", say: c.unknown[id] ?? "这事我不清楚，帮不上你。", mustInclude: [], forbid: secretKeys }, tag: "不清楚" };
}
