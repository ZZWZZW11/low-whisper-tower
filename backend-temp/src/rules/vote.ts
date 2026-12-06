// 集会表决（规则书 集会 4、第 19 块）。权重用「半票」整数：镇长 3，其余 2，避免小数误差。
import type { Ctx } from "../core/ctx.ts";
import { addEvent } from "../core/log.ts";
import { getSusp, getTrust } from "../core/state.ts";
import type { Actor, AssemblyVerdict, NpcId, PendingVote } from "../core/types.ts";
import { addDanger } from "./town.ts";
import { addSusp } from "./suspicion.ts";
import { banishNpc, killNpc } from "./death.ts";
import { current } from '../engine/social.ts';

type Vote = "赞成" | "反对" | "弃权";

function weightOf(ctx: Ctx, id: Actor): number {
  if (id === "PLAYER") return Math.round((ctx.cfg.p.assembly.playerWeight as number) * 2);
  return id === "N01" ? Math.round((ctx.cfg.p.assembly.mayorWeight as number) * 2) : 2;
}

/** 按 assembly.voteOrder 逐个算 NPC 票，玩家最后。返回等待玩家表态的中间结果。 */
export function computeNpcVotes(ctx: Ctx, accused: Actor, accuser: Actor, attendees: readonly NpcId[], evidenceIds: string[]): PendingVote {
  const { cfg, w } = ctx;
  const a = cfg.p.assembly;
  const order = (a.voteOrder as NpcId[]).filter((id) => attendees.includes(id));
  const votes: Record<string, Vote> = {};
  const scores: Record<string, number> = {};
  let yesCount = 0;
  let yesW = 0;
  let totalW = 0;
  for (const id of order) {
    const wt = weightOf(ctx, id);
    if (id === accused) {
      votes[id] = "反对";
      totalW += wt;
      continue;
    }
    let vote: Vote;
    const decision=current(ctx,id,'withhold',accused)??current(ctx,id,'testify',accused);
    if(decision && id!==accuser) {
      vote=decision.kind==='testify'?'赞成':'反对';decision.status='kept';
    } else if (id === accuser) {
      vote = "赞成";
    } else {
      const adj = Math.trunc((getTrust(w, id, accuser) - getTrust(w, id, accused)) / 2);
      const v = getSusp(w, id, accused) + adj + (a.voteStep as number) * yesCount;
      scores[id] = v;
      vote = v >= (a.voteScoreYes as number) ? "赞成" : "反对";
    }
    votes[id] = vote;
    totalW += wt;
    if (vote === "赞成") {
      yesCount += 1;
      yesW += wt;
    }
  }
  // 被指认的 NPC 在场时固定投反对，计入分母（19.1：NPC 与被指认者合计 6.5）。他不在 voteOrder 里，要单独加。
  if (accused !== "PLAYER" && attendees.includes(accused) && votes[accused] === undefined) {
    votes[accused] = "反对";
    totalW += weightOf(ctx, accused);
  }
  return { accused, accuser, evidenceIds, votes, scores, yesWeight: yesW, totalWeight: totalW };
}

/** 玩家最后投票。被指认者是玩家时固定投反对并计入分母。choice 为 null 表示玩家不在场。 */
export function finalizeVote(ctx: Ctx, pv: PendingVote, choice: Vote | null): AssemblyVerdict {
  const { cfg } = ctx;
  let yes = pv.yesWeight;
  let total = pv.totalWeight;
  const votes: Record<string, Vote> = { ...pv.votes };
  const wt = weightOf(ctx, "PLAYER");
  if (pv.accused === "PLAYER") {
    // 被指认者是玩家：固定投反对并计入分母，不论是否到场。
    votes["PLAYER"] = "反对";
    total += wt;
  } else if (choice !== null) {
    votes["PLAYER"] = choice;
    if (choice !== "弃权") total += wt;
    if (choice === "赞成") yes += wt;
  }
  const ratio = total > 0 ? yes / total : 0;
  // 整数比较，避免小数误差：yes/total ≥ 比例 ⇔ yes×100 ≥ total×比例×100。
  const needPct = Math.round((cfg.p.assembly.convictRatio as number) * 100);
  // 被指认者是玩家时用 playerExecuteRatio，否则用 executeRatio（见 decisions.md 第 10 条，规则书未写，实现时的暂定）。
  const executePct = Math.round(((pv.accused === "PLAYER" ? cfg.p.assembly.playerExecuteRatio : cfg.p.assembly.executeRatio) as number) * 100);
  const convicted = total > 0 && yes * 100 >= total * needPct;
  let kind: AssemblyVerdict["kind"] = "无罪";
  if (convicted) kind = yes * 100 >= total * executePct ? "处死" : "驱逐";
  return { kind, accused: pv.accused, accuser: pv.accuser, yes: yes / 2, total: total / 2, ratio, votes, scores: pv.scores };
}

/** 把裁决写回世界：死亡、驱逐、玩家处置、危险值、公开事件。 */
export function applyVerdict(ctx: Ctx, v: AssemblyVerdict): void {
  const { w, cfg } = ctx;
  const loc = cfg.world.assemblyLocation;
  const name = v.accused === "PLAYER" ? "外乡修钟匠" : (cfg.npcById[v.accused]?.name ?? v.accused);
  w.assembly?.results.push(v);
  addEvent(w, {
    kind: "verdict", actor: v.accuser, target: v.accused, location: loc, visibility: "public",
    text: `集会表决「${name}」：${v.kind}（赞成 ${v.yes}/${v.total}）`,
    knownBy: w.assembly?.attendees ?? [], data: { ratio: v.ratio, votes: v.votes, scores: v.scores },
  });
  if (v.kind === "无罪" || v.kind === "驳回") return;
  if (v.accused === "PLAYER") {
    addDanger(ctx, cfg.p.danger.perVerdictExtra as number, "玩家被集会定罪");
    w.pendingFail = v.kind === "处死"
      ? { ending: "E04", reason: "被集会处死，钟楼上绞起了钟绳" }
      : { ending: "E05", reason: "被集会驱逐，你被送出镇外" };
    return;
  }
  if (v.kind === "处死") {
    killNpc(ctx, {
      victim: v.accused, source: "集会", actionId: "ASM", actor: v.accuser, location: loc,
      result: "处死", text: `${name}被集会处死`, execution: true,
    });
  } else {
    banishNpc(ctx, v.accused, `${name}被集会驱逐`, loc, "集会", cfg.p.danger.perVerdictExtra as number);
  }
}

/** 平票或镇长缺席的特例：驳回，被指认者怀疑 −10。 */
export function dismissWithoutMayor(ctx: Ctx, accused: Actor, accuser: Actor, attendees: readonly NpcId[]): AssemblyVerdict {
  const drop = ctx.cfg.p.assembly.mayorAbsentAcquitDrop as number;
  for (const obs of attendees) if (obs !== accused) addSusp(ctx, obs, accused, drop);
  return { kind: "驳回", accused, accuser, yes: 0, total: 0, ratio: 0, votes: {}, scores: {} };
}
