// 对话（规则书 第 7 块）。D01 询问 D02 试探 D03 撒谎 D04 威胁 D05 示好 D06 承诺 D07 求助 D08 安抚 D09 自由输入。
// 流程：校验 → 扣 AP → 写记忆 → 按意图更新状态 → 释放条件判定 → 生成回复（agent 只负责措辞）。
import { runAgent } from "../../agent/index.ts";
import type { AgentRuntime } from "../../agent/index.ts";
import type { Ctx } from "../core/ctx.ts";
import { addClue, addMemory } from "../core/log.ts";
import { getTrust } from "../core/state.ts";
import type { LocId, NpcId, Todo } from "../core/types.ts";
import { newEvidence } from "../rules/evidence.ts";
import { addPsyche } from "../rules/psyche.ts";
import { deliverClaim, makeClaim } from "../rules/rumor.ts";
import { addSusp } from "../rules/suspicion.ts";
import { addDanger } from "../rules/town.ts";
import { done, fail, spendAp } from "./actions.ts";
import type { ActResult } from "./actions.ts";
import { knownRefs, makeRequest } from "./context.ts";
import { planReply } from "./reply.ts";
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

/** 7.3：满足任意两项才说出秘密；软肋被触及时一项即可。 */
export function releaseOk(ctx: Ctx, id: NpcId, touchedWeakness: boolean, gift: boolean): boolean {
  const { w, cfg } = ctx;
  const r = cfg.p.dialogue.release;
  let n = 0;
  if (getTrust(w, id, "PLAYER") >= r.trust) n++;
  if (w.npcs[id].psyche.F >= r.fear) n++;
  if (gift || w.npcs[id].bondGiven > 0) n++;
  return n >= (touchedWeakness ? 1 : 2);
}

function weaknessTouched(ctx: Ctx, id: NpcId, text: string, kind: DialogueKind): boolean {
  const wk = ctx.cfg.npcById[id]!.weakness;
  if (kind === "threat" && wk.includes("怕死")) return true;
  if (kind === "friendly" && wk.includes("亲情")) return true;
  if (kind === "promise" && wk.includes("名誉")) return true;
  return wk.split("/").some((k) => k && text.includes(k.slice(0, 2)));
}

export async function talk(ctx: Ctx, rt: AgentRuntime, t: TalkInput): Promise<ActResult> {
  const { w, cfg } = ctx;
  const id = t.target;
  const loc = w.player.location as LocId;
  if (!npcsHere(ctx).includes(id)) return fail("目标已离开");
  const used = w.player.talksThisSlot[id] ?? 0;
  if (used >= cfg.p.dialogue.maxRoundsPerTarget) return fail("这一段和他说得够多了");
  if (!spendAp(ctx, cfg.p.actionsCost.talk)) return fail("行动点不足");
  w.player.talksThisSlot[id] = used + 1;
  walkTo(ctx, id);
  const hearers = hearersOfPlayer(ctx, id);
  const text = t.text ?? defaultText(ctx, t);
  for (const h of hearers) addMemory(w, { holder: h, kind: "heard", text, speaker: "PLAYER", location: loc });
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

  // 秘密释放
  let secretLine = "";
  const asking = t.kind === "ask" || t.kind === "probe" || t.kind === "free";
  const asks = asking && !!t.text && /秘密|真相|实话|那晚/.test(t.text);
  const confessedBefore = w.flags[`revealed:${id}`] === true;
  if (asks && releaseOk(ctx, id, weaknessTouched(ctx, id, t.text ?? "", t.kind), !!t.gift)) {
    secretLine = revealSecret(ctx, id);
    if (secretLine) { notes.push(secretLine); w.flags[`revealed:${id}`] = true; }
  }
  if (t.gift) w.npcs[id].bondGiven += 1;
  if (t.buy) {
    const r = buyInfo(ctx, id, !!t.gift);
    if (r) notes.push(r);
  }

  // 被问到自己的秘密话题：先给掩饰说法，作为 NPC 的主张写入听者记忆，供后续矛盾检测。
  // 已经交代过的人不再掩饰：再问一次，他把交代过的话重复一遍。
  const cv = cfg.content.cover[id];
  const coverTopic = !!cv && (t.kind === "ask" || t.kind === "probe") && (!t.topic || t.topic === cv.topic) && /那晚|昨夜|封签|账|钥匙.*(你|见过|拿|偷)|你.*钥匙/.test(text);
  const repeatConfession = !secretLine && confessedBefore && (asks || coverTopic);
  let coverGiven = false;
  if (coverTopic && !secretLine && !confessedBefore && cv) {
    const cc = makeClaim(ctx, { kind: "info", subject: id, text: cv.text, origin: id, speaker: id, location: loc, topic: cv.topic, prop: cv.prop, isLie: true });
    const others = hearers.filter((h) => h !== id);
    deliverClaim(ctx, cc, id, others, 1);
    if (!w.claims.some((x) => x.id === cc.id)) w.claims.push(cc);
    notes.push(`他的说法：${cv.text}`);
    coverGiven = true;
  }
  // 说出秘密后，真话也作为带话题的主张写入，推翻先前的掩饰
  if (secretLine && cv && id === "N04") {
    const tc = makeClaim(ctx, { kind: "info", subject: id, text: "我那晚喝醉睡着了", origin: id, speaker: id, location: loc, topic: cv.topic, prop: "drunk" });
    deliverClaim(ctx, tc, id, hearers.filter((h) => h !== id), 1);
  }

  // 回复：规则层先定好这一轮怎么回应、必须说出什么（reply.ts），agent 只负责措辞，guard 校验有没有说完整。
  const rp = planReply(ctx, id, { kind: t.kind, text, asks, revealed: !!secretLine || repeatConfession, coverGiven, ...(subject ? { subject } : {}) });
  const req = makeRequest(ctx, id, "speak", { playerSaid: text, intent: t.kind, reply: rp.plan });
  if (rp.plan.publicAnswer) {
    // 普通回答只发送公开背景；私有目标、软肋、记忆与证据均不可进入模型请求。
    req.ctx.npc = { ...req.ctx.npc, goal: "", stance: "", weakness: "" };
    req.ctx.memories = w.memories.filter((m) => m.holder === id && m.kind === "seed" && cfg.content.background.includes(m.text))
      .map((m) => ({ id: m.id, kind: m.kind, text: m.text, speaker: String(m.speaker), day: m.day, slot: m.slot }));
    req.ctx.evidence = [];
    req.ctx.suspicion = {};
  }
  const out = await runAgent(rt, req, knownRefs(ctx, id));
  w.adopted.push({ tick: w.tick, kind: "speak", npc: id, output: out });
  const say = out.output.say ?? rp.plan.say;
  addMemory(w, { holder: id, kind: "told", text: say, speaker: id, location: loc });
  addClue(w, `${cfg.npcById[id]?.name}说：${say}`, "某人说");
  const tag = rp.plan.publicAnswer ? (/不清楚|不知道|不知情|没听说|无法答复|没有掌握/.test(say) ? "不清楚" : "回应") : rp.tag;
  const label = cfg.p.dialogue.showStance ? `【${tag}】` : "";
  return done(`${cfg.npcById[id]?.name}${label}：「${say}」${notes.length ? "\n  → " + notes.join("；") : ""}`, { say, notes, stance: rp.plan.stance, tag, source: out.source, ...(out.reason ? { reason: out.reason } : {}) });
}

/**
 * 买消息（规则书 12.3 E02）：只有柳三娘卖。要付出价值（gift），从消息库里给玩家一条他还没有的新主张。
 * 成交一次计 1，同一时段最多计 1。买到的人证 / 传闻成为玩家的证据，同时写进线索簿。
 */
function buyInfo(ctx: Ctx, id: NpcId, paid: boolean): string {
  const { w, cfg } = ctx;
  if (id !== "N05") return "他不卖消息";
  if (!paid) return "柳三娘：「空口买卖？客官得先给点价码。」";
  const have = new Set(w.evidence.filter((e) => e.knownBy.includes("PLAYER")).map((e) => e.clueId));
  const next = cfg.content.trade.find((x) => !have.has(x.id));
  if (!next) return "柳三娘：「能卖的都卖给你了。」";
  // 不在场类（alibi）为被指对象开脱，指控类加压。T01 同时推翻戚守「我巡过夜」的说法。
  const ev = newEvidence(ctx, {
    kind: next.kind, text: next.text, pointsTo: next.subject, origin: "N05", foundBy: "PLAYER", location: "L3",
    knownBy: ["N05", "PLAYER"], clueId: next.id, ...(next.topic ? { topic: next.topic } : {}),
    ...(next.refutes ? { refutes: next.refutes } : {}), ...(next.claimKind === "alibi" ? { exculpates: true } : {}),
  });
  addClue(w, next.text, "某人说");
  if (!w.player.purchasedThisSlot["N05"]) {
    w.player.purchasedThisSlot["N05"] = true;
    w.player.purchases["N05"] = (w.player.purchases["N05"] ?? 0) + 1;
  }
  return `买到一条消息：${next.text}（证据 ${ev.id}，累计成交 ${w.player.purchases["N05"]} 次）`;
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

/** 说出秘密：写入主张和证据，知情范围加上玩家。 */
export function revealSecret(ctx: Ctx, id: NpcId): string {
  const { w, cfg } = ctx;
  const sc = cfg.content.secretClaims[id];
  if (!sc) return "";
  const dup = w.evidence.some((e) => e.pointsTo === sc.pointsTo && e.text === sc.text);
  if (dup) return "";
  newEvidence(ctx, { kind: sc.kind, text: sc.text, pointsTo: sc.pointsTo, origin: id, foundBy: "PLAYER", location: w.player.location as LocId, knownBy: [id] });
  addClue(w, sc.text, "某人说");
  return `${cfg.npcById[id]?.name}说出了秘密：${sc.text}`;
}
