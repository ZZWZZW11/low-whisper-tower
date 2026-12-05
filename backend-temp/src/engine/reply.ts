// 对话回应计划（试玩反馈：NPC 回话说一半、没有有效信息，玩家也分不清他是在说实话还是在糊弄）。
// 规则层在这里定好「这一轮他怎么回应、必须说出什么」，agent 只负责措辞；guard 再校验台词有没有把话说完整、有没有泄露不该说的。
import type { SpeakPlan } from "../../agent/types.ts";
import type { Ctx } from "../core/ctx.ts";
import { getSusp } from "../core/state.ts";
import type { NpcId } from "../core/types.ts";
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

export function planReply(ctx: Ctx, id: NpcId, o: ReplyInput): ReplyPlan {
  const { cfg, w } = ctx;
  const c = cfg.content;
  const sc = c.secretClaims[id];
  const cv = c.cover[id];
  const secretKeys = sc?.keys ?? [];

  if (o.revealed && sc) return { plan: { stance: "reveal", say: sc.say, mustInclude: sc.keys, forbid: [] }, tag: "说实话" };
  if (o.coverGiven && cv) return { plan: { stance: "cover", say: cv.text, mustInclude: cv.keys, forbid: secretKeys }, tag: "在撒谎" };

  const evade = (): ReplyPlan => ({ plan: { stance: "evade", say: c.evade[id] ?? "我不想说这个。", mustInclude: [], forbid: secretKeys }, tag: "不想搭理你" });
  if (o.kind === "threat") return evade();
  if (o.asks) return evade();

  const fixed = c.replies[o.kind];
  if (fixed) return { plan: { stance: "plain", say: fixed, mustInclude: [], forbid: secretKeys }, tag: "回应" };

  // ask / probe / free 的普通回答。对玩家戒心太重时不接话。
  if (getSusp(w, id, "PLAYER") >= (cfg.p.dialogue.stonewallSuspicion as number)) return evade();

  // 仅使用明确标记为公开的资料。其他记忆可能包含秘密或未经核实的传闻。
  const npc = cfg.npcById[id]!;
  const identity = /你是谁|你叫什么|你的名字|你是做什么|你做什么|你在镇上做什么|你平时做什么|你的工作|你的职责|什么身份|什么职业/.test(o.text);
  const background = /镇上.*(发生|怎么|什么|情况)|小镇.*(发生|怎么|什么|情况)|钟楼.*(发生|怎么|情况)|钟.*(停|怎么)|钥匙.*(怎么|发生|失踪)/.test(o.text);
  const fallback = identity ? `我是${npc.name}，是镇上的${npc.title}。`
    : background ? (c.background[0] ?? c.unknown[id] ?? "这事我不清楚。")
    : (c.unknown[id] ?? "这事我不清楚，帮不上你。");
  const publicText = [npc.name, npc.title, ...c.background].join(" ");
  const forbidden = [...new Set(Object.values(c.secretClaims).flatMap((secret) => secret.keys))]
    .filter((key) => key && !publicText.includes(key));
  return { plan: { stance: "plain", publicAnswer: true, say: fallback,
    mustInclude: identity ? [npc.title] : [], forbid: forbidden }, tag: identity || background ? "回应" : "不清楚" };
}
