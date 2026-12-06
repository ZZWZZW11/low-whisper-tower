// 对话（规则书 第 7 块）。D01 询问 D02 试探 D03 撒谎 D04 威胁 D05 示好 D06 承诺 D07 求助 D08 安抚 D09 自由输入。
// 与自由聊天共用对白生成与来源校对，成功后再结算付费动作与听闻。
import type { AgentRuntime } from "../../agent/index.ts";
import type { Ctx } from "../core/ctx.ts";
import { addClue } from "../core/log.ts";
import { getTrust } from "../core/state.ts";
import type { LocId, NpcId, Todo } from "../core/types.ts";
import { newEvidence } from "../rules/evidence.ts";
import { addPsyche } from "../rules/psyche.ts";
import { deliverClaim, makeClaim } from "../rules/rumor.ts";
import { addSusp } from "../rules/suspicion.ts";
import { addDanger } from "../rules/town.ts";
import { done, fail, spendAp } from "./actions.ts";
import type { ActResult } from "./actions.ts";
import { proposeSpeech, commitSpeech, finishDeflection, replyStance } from './conversation.ts';
import { hearersOfPlayer, npcsHere, walkTo } from "./scene.ts";

export const DIALOGUE_KINDS = ["ask", "probe", "lie", "threat", "friendly", "promise", "help", "soothe", "free"] as const;
export type DialogueKind = (typeof DIALOGUE_KINDS)[number];

export interface TalkInput {
  target: NpcId;
  kind: DialogueKind;
  /** 玩家的话，D09 自由输入或附带原话。 */
  text?: string;
  /** 说的主题：某个 NPC，用于散布、询问、撒谎。 */
  about?: string;
  /** 附带出示的证据编号。 */
  evidenceId?: string;
  /** 说的是不是事实：撒谎时为 true 表示玩家在编造。 */
  fabricated?: boolean;
  /** 给对方的价值：钱、情报、兑现的承诺。 */
  gift?: boolean;
  /** 话题与命题，用于矛盾检测，如 key_night / drunk。没有就不参与检测。 */
  topic?: string;
  prop?: string;
  /** 向柳三娘买消息：付出价值（gift）换一条她的新主张。成交计入 E02。 */
  buy?: boolean;
}

export async function talk(ctx: Ctx, rt: AgentRuntime, t: TalkInput): Promise<ActResult> {
  const { w, cfg } = ctx;
  const id = t.target;
  const loc = w.player.location as LocId;
  if (!npcsHere(ctx).includes(id)) return fail("目标已离开");
  const used = w.player.talksThisSlot[id] ?? 0;
  if (used >= cfg.p.dialogue.maxRoundsPerTarget) return fail("这一段和他说得够多了");
  if (w.player.ap < cfg.p.actionsCost.talk) return fail("行动点不足");
  const text = t.text || defaultText(ctx,t);
  const goods = t.buy && t.gift && id === 'N05' ? cfg.content.trade.find(x => !w.evidence.some(e => e.clueId === x.id && e.knownBy.includes('PLAYER'))) : undefined;
  const speech = await proposeSpeech(ctx,rt,id,text,{intent:t.kind,about:t.about,gift:t.gift,
    shown:t.evidenceId ? w.evidence.find(e=>e.id===t.evidenceId)?.text : undefined,
    purchase:t.buy ? {available:!!goods,goods:w.flags['order:waiting']?'密封交给白芷，不得向付款人透露内容':goods?.text} : undefined});
  if (speech.recovery) return finishDeflection(ctx,id,text,speech);
  // An unanswered inquiry leaves a conversational memory, not a paid investigation.
  if ((t.kind==='ask' || t.kind==='probe') && !t.buy && !t.gift && !t.evidenceId && !speech.source && !speech.social) {
    commitSpeech(ctx,id,text,speech);
    return done(speech.say,{say:speech.say,source:'model',stance:replyStance(speech),cost:0});
  }
  spendAp(ctx,cfg.p.actionsCost.talk);
  w.player.talksThisSlot[id] = used + 1;
  walkTo(ctx,id);
  const hearers = hearersOfPlayer(ctx,id);
  const notes: string[] = [];
  const subject = t.about && t.about !== "PLAYER" ? t.about : undefined;

  switch (t.kind) {
    case "ask": case "probe":
      w.flags[`weak:${id}`] = true;
      notes.push("（询问，只记入记忆）");
      break;
    case "friendly":
      addPsyche(ctx, id, cfg.p.psyche.friendly);
      w.trust[`${id}>PLAYER`] = Math.min(100, getTrust(w, id, "PLAYER") + 3);
      addDanger(ctx, cfg.p.danger.clearOrFriendly as number, "示好成功");
      break;
    case "soothe":
      addPsyche(ctx, id, cfg.p.psyche.soothe);
      addDanger(ctx, cfg.p.danger.clearOrFriendly as number, "安抚成功");
      break;
    case "threat":
      addPsyche(ctx, id, cfg.p.psyche.threat);
      w.trust[`${id}>PLAYER`] = Math.max(0, getTrust(w, id, "PLAYER") - 10);
      w.flags[`threat:${id}`] = w.day;
      break;
    case "promise": {
      const todo: Todo = { id: `T${++w.counters.T}`, kind: "promise", text, dueDay: w.day + 1, from: "PLAYER", target: id };
      w.npcs[id].todos.push(todo);
      break;
    }
    case "help": {
      w.npcs[id].todos.push({ id: `T${++w.counters.T}`, kind: "help", text, dueDay: w.day + 1, from: "PLAYER", target: id });
      break;
    }
    default:
      break;
  }

  // 主张：散布消息或说出对某人的指控/澄清
  if (subject && (t.kind === "free" || t.kind === "lie" || t.kind === "ask" || t.kind === "probe")) {
    const kind = t.kind === "ask" || t.kind === "probe" ? "ask" : t.kind === "lie" ? "accuse" : "accuse";
    const claim = makeClaim(ctx, {
      kind, subject, text, origin: "PLAYER", speaker: "PLAYER", location: loc,
      ...(t.evidenceId ? { evidenceId: t.evidenceId } : {}), isLie: !!t.fabricated,
      ...(t.topic ? { topic: t.topic } : {}), ...(t.prop ? { prop: t.prop } : {}),
    });
    if (kind === "accuse") {
      w.player.lastClaimId = claim.id;
      const d = deliverClaim(ctx, claim, "PLAYER", hearers, 1, 1);
      for (const x of d) if (x.delta !== 0) notes.push(`${cfg.npcById[x.hearer]?.name}对${cfg.npcById[subject]?.name}的怀疑 ${x.delta > 0 ? "+" : ""}${x.delta}`);
      w.player.lies.push(...(t.fabricated ? [{ claimId: claim.id, text }] : []));
    }
  }
  if (t.kind === "lie" && !subject) w.player.lies.push({ claimId: "", text });

  // 说法与已知事实矛盾：玩家第一人称自述与事实不符
  if (t.kind === "lie" && t.fabricated && contradictsKnown(ctx, id, subject)) {
    addSusp(ctx, id, "PLAYER", cfg.p.dialogue.lieCaught.suspicion, `lie:${w.tick}`);
    w.trust[`${id}>PLAYER`] = Math.max(0, getTrust(w, id, "PLAYER") + cfg.p.dialogue.lieCaught.trust);
    notes.push("谎话被识破：信任 −15，怀疑 +10");
  }

  if (t.gift) w.npcs[id].bondGiven += 1;
  if (t.buy && speech.social?.kind==='trade') {
    const r = buyInfo(ctx, id, !!t.gift);
    if (r) notes.push(r);
  }

  commitSpeech(ctx,id,text,speech);
  return done(speech.say,{say:speech.say,source:'model',stance:replyStance(speech),cost:cfg.p.actionsCost.talk,notes});
}

/**
 * 买消息（规则书 12.3 E02）：只有柳三娘卖。要付出价值（gift），从消息库里给玩家一条他还没有的新主张。
 * 成交一次计 1，同一时段最多计 1。买到的人证 / 传闻成为玩家的证据，同时写进线索簿。
 */
export function buyInfo(ctx: Ctx, id: NpcId, paid: boolean): string {
  const { w, cfg } = ctx;
  if (id !== "N05") return "他不卖消息";
  if (!paid) return "未付价码，交易未完成。";
  const have = new Set(w.evidence.filter((e) => e.knownBy.includes("PLAYER")||e.id===w.flags['order:evidence']).map((e) => e.clueId));
  const next = cfg.content.trade.find((x) => !have.has(x.id));
  if (!next) return "没有可交易的新消息。";
  // 不在场类（alibi）为被指对象开脱，指控类加压。T01 同时推翻戚守「我巡过夜」的说法。
  const sealed=!!w.flags['order:waiting'];
  const ev = newEvidence(ctx, {
    kind: next.kind, text: next.text, pointsTo: next.subject, origin: "N05", foundBy: sealed?'N05':'PLAYER', location: "L3",
    knownBy: sealed?['N05']:["N05", "PLAYER"], clueId: next.id, ...(next.topic ? { topic: next.topic } : {}),
    ...(next.refutes ? { refutes: next.refutes } : {}), ...(next.claimKind === "alibi" ? { exculpates: true } : {}),
  });
  if(sealed){w.flags['order:paid']=true;w.flags['order:evidence']=ev.id;delete w.flags['order:waiting'];}
  addClue(w, sealed?'已付款，取得一封交给白芷的密信。':next.text, "某人说");
  if (!w.player.purchasedThisSlot["N05"]) {
    w.player.purchasedThisSlot["N05"] = true;
    w.player.purchases["N05"] = (w.player.purchases["N05"] ?? 0) + 1;
  }
  return `买到一条消息：${sealed?'收信人：白芷（密封）':next.text}（累计成交 ${w.player.purchases["N05"]} 次）`;
}

function defaultText(ctx: Ctx, t: TalkInput): string {
  const nm = t.about ? ctx.cfg.npcById[t.about]?.name ?? t.about : "";
  switch (t.kind) {
    case "ask": return nm ? `你知道${nm}的事吗？` : "最近镇上有什么新鲜事？";
    case "probe": return nm ? `${nm}那晚在哪里？` : "那天夜里你在哪里？";
    case "lie": return nm ? `我听说${nm}有问题。` : "我什么都没做。";
    case "threat": return "把你知道的说出来，否则你自己担着。";
    case "friendly": return "你辛苦了，有什么我能帮的？";
    case "promise": return "我会替你说话的。";
    case "help": return "能帮我一个忙吗？";
    case "soothe": return "别怕，没事的。";
    default: return "……";
  }
}

function contradictsKnown(ctx: Ctx, listener: NpcId, subject?: string): boolean {
  if (!subject) return false;
  // 听者手里有指向该对象的开脱证据，而玩家说的是指控 → 视为与已知事实矛盾
  return ctx.w.evidence.some((e) => e.knownBy.includes(listener) && e.pointsTo === subject && e.exculpates && !e.destroyed);
}
