// 腐化（规则书 10.x、E07）。把可腐化的 NPC 变成自己人。
//   条件 10.1：对方可腐化；玩家已知其软肋；先为其付出一次价值。
//   手段 10.2：钱（柳三娘）、情报（白芷）、承诺（戚守）、办成一件事（阿朔）。每名 NPC 有一个对口手段，另一种手段可以补位。
//   等级 10.3：1 级·合作，2 级·效忠。升级需要两次不同手段（升级所需次数规则书标「待测试」，见 params.corruption）。
//   效果 10.4：1 级时替玩家说好话（对方怀疑 −8）；2 级时作伪证（强度 15）、通风报信（告知集会议程和他人怀疑）、夜里望风。
//   反噬 10.5：被腐化者暴露（怀疑 ≥70 或被质询），玩家危险值 +10；2 级者的证词转为指向玩家的人证，强度 12。
import type { Ctx } from "../core/ctx.ts";
import { addClue, addEvent, addMemory } from "../core/log.ts";
import { getSusp, getTrust } from "../core/state.ts";
import type { NpcId } from "../core/types.ts";
import { NPC_IDS } from "../core/types.ts";
import { newEvidence } from "../rules/evidence.ts";
import { addSusp } from "../rules/suspicion.ts";
import { addDanger } from "../rules/town.ts";
import { done, fail, spendAp } from "./actions.ts";
import type { ActResult } from "./actions.ts";
import { inTown, npcsHere } from "./scene.ts";

export type Method = "money" | "info" | "promise" | "deed";

/** 每名可腐化 NPC 的对口手段（规则书 10.2）。首次拉拢必须用对口手段（1 级），第二次换任意不同手段（2 级）。decisions.md 第 17 条。 */
export const FITTING: Partial<Record<NpcId, Method>> = { N05: "money", N03: "info", N04: "promise", N06: "deed" };

export const METHOD_NAMES: Record<Method, string> = { money: "钱", info: "情报", promise: "承诺", deed: "办成一件事" };

/** 玩家是否已知某 NPC 的软肋：听过他的心声，或试探时触及。落在 flags 里，由 listen 和 talk 写入。 */
export function knowsWeakness(ctx: Ctx, id: NpcId): boolean {
  return ctx.w.flags[`weak:${id}`] === true;
}

export function recruitmentBlock(ctx: Ctx, id: NpcId, method: Method): ActResult|undefined {
  const { w, cfg } = ctx;
  const c = cfg.p.corruption;
  if (!c.enabled) return fail("这里没有这条路");
  if(id==='N06'&&w.flags['independent:N06'])return fail('这份约定止于引路，他没有答应效忠。');
  const n = w.npcs[id];
  const nc = cfg.npcById[id]!;
  if (!npcsHere(ctx).includes(id)) return fail("他不在这里");
  if (!nc.corruptible) return fail(`${nc.name}不吃这一套`);
  if (!(c.methods as string[]).includes(method)) return fail("没有这种手段");
  if (!knowsWeakness(ctx, id)) return fail(`你还不清楚${nc.name}的软肋，先观察、听他的心声或试探`);
  if (getSusp(w, id, "PLAYER") >= (c.refuseSuspicion as number)) return fail(`${nc.name}对你戒心太重，不会收下`);
  if (n.corruption >= 2) return fail(`${nc.name}已经是你的人了`);
  if (n.corruptionMethods.includes(method)) return fail("同一种手段不能算两次，换一种");
  if (n.corruptionMethods.length === 0 && FITTING[id] !== method) return fail(`${nc.name}对${METHOD_NAMES[method]}不为所动，要先投其所好`);
  if (w.player.ap<c.apCost) return fail("行动点不足");
}

/** 记一次有效拉拢并升级。钥匙交给阿朔（办成一件事）也走这里。调用方负责扣 AP。 */
export function grant(ctx: Ctx, id: NpcId, method: Method): ActResult {
  const { w, cfg } = ctx;
  const n = w.npcs[id];
  const nc = cfg.npcById[id]!;
  if (!n.corruptionMethods.includes(method)) n.corruptionMethods.push(method);
  n.bondGiven += 1;
  w.trust[`${id}>PLAYER`] = Math.min(100, getTrust(w, id, "PLAYER") + 10);
  const before = n.corruption;
  n.corruption = (n.corruptionMethods.length >= 2 ? 2 : 1) as 1 | 2;
  addMemory(w, { holder: id, kind: "heard", text: `外乡人${METHOD_NAMES[method]}，我收下了`, speaker: "PLAYER", location: w.player.location!, importance: 7 });
  addEvent(w, { kind: "corrupt", actor: "PLAYER", target: id, location: w.player.location!, text: `${nc.name}被你拉拢（${METHOD_NAMES[method]}）`, visibility: "private", knownBy: ["PLAYER", id] });
  addClue(w, `${nc.name}${n.corruption === 2 ? "愿意替你效力" : "愿意和你合作"}`, "我看到");
  return done(`${nc.name}收下了你的${METHOD_NAMES[method]}。他现在${n.corruption === 2 ? "愿意替你效力（2 级）" : "愿意和你合作（1 级）"}${before === 0 ? "" : "，关系更近了一步"}`, { level: n.corruption });
}

/** 1 级起：晨钟时，被腐化者在场地替玩家说好话，使在场的其他人对玩家的怀疑 −8。每名被腐化者每天一次。 */
export function corruptedSpeak(ctx: Ctx): void {
  const { w, cfg } = ctx;
  const d = cfg.p.corruption.talkSuspicion as number;
  for (const id of NPC_IDS) {
    const n = w.npcs[id];
    if (!n.alive || n.fled || n.corruption < 1 || !n.location) continue;
    if (w.flags[`cspeak:${id}:${w.day}`]) continue;
    const others = NPC_IDS.filter((o) => o !== id && w.npcs[o].alive && w.npcs[o].location === n.location);
    if (others.length === 0) continue;
    w.flags[`cspeak:${id}:${w.day}`] = true;
    for (const o of others) addSusp(ctx, o, "PLAYER", d);
  }
}

/** 2 级：通风报信。玩家与该 NPC 同处时自动得知本日集会议程和他听到的最高怀疑。写入线索簿。 */
export function corruptedTipoff(ctx: Ctx): string | null {
  const { w, cfg } = ctx;
  for (const id of npcsHere(ctx)) {
    if (w.npcs[id].corruption < 2 || w.flags[`tip:${id}:${w.day}${w.slot}`]) continue;
    w.flags[`tip:${id}:${w.day}${w.slot}`] = true;
    const top = [...NPC_IDS, "PLAYER" as const].filter((t) => t !== id && (t === "PLAYER" || w.npcs[t].alive)).map((t) => [t, getSusp(w, id, t)] as const).sort((a, b) => b[1] - a[1])[0];
    const plan = w.assemblyPlan;
    const text = `${cfg.npcById[id]?.name}悄悄告诉你：${plan && plan.day === w.day ? `今晚出席 ${plan.attending.length} 人。` : ""}他最怀疑的是${top ? (top[0] === "PLAYER" ? "你" : cfg.npcById[top[0]]?.name) : "没有人"}（${top?.[1] ?? 0}）`;
    addClue(w, text, "某人说");
    return text;
  }
  return null;
}

/** 2 级：夜里望风。该 NPC 与玩家同地点时，玩家被察觉的目击者不含他（见 watchersOfPlayer 的调用方）。 */
export function isLookout(ctx: Ctx, id: NpcId): boolean {
  return ctx.w.npcs[id].alive && ctx.w.npcs[id].corruption >= 2 && ctx.w.slot === "evening";
}

/**
 * 2 级：作伪证。给指定对象一条人证，强度 15，来源是被腐化者。每个被腐化者每天最多一条。
 * 玩家在场时由玩家发起；失败条件是该 NPC 不在场或已是 2 级以下。
 */
export function falseWitness(ctx: Ctx, id: NpcId, pointsTo: NpcId, text: string): ActResult {
  const { w, cfg } = ctx;
  const n = w.npcs[id];
  if (!npcsHere(ctx).includes(id)) return fail("他不在这里");
  if (n.corruption < 2) return fail("他还没到愿意为你作伪证的地步");
  if (id === pointsTo) return fail("不能让他指证自己");
  if (!inTown(ctx, pointsTo)) return fail(`${cfg.npcById[pointsTo]?.name}已经不在镇上了，没法再指证他`);
  if (w.flags[`fw:${id}:${w.day}`]) return fail("他今天已经作过一次证了");
  if (!text.trim()) return fail("要他说什么？");
  if (!spendAp(ctx, 1)) return fail("行动点不足");
  w.flags[`fw:${id}:${w.day}`] = true;
  const ev = newEvidence(ctx, {
    kind: "witness", text: `${cfg.npcById[id]?.name}作证：${text}`, pointsTo, origin: id, foundBy: "PLAYER",
    location: w.player.location!, knownBy: [id, "PLAYER"], forged: true, strength: cfg.p.corruption.evidenceWitness as number,
  });
  return done(`${cfg.npcById[id]?.name}答应替你作证（证据 ${ev.id}，强度 ${cfg.p.corruption.evidenceWitness}）`, { evidenceId: ev.id });
}

/** 10.5：被腐化者暴露。怀疑 ≥70 或被质询时触发一次：危险值 +10；2 级者生成指向玩家的人证，强度 12。 */
export function checkExposure(ctx: Ctx): void {
  const { w, cfg } = ctx;
  const c = cfg.p.corruption;
  for (const id of NPC_IDS) {
    const n = w.npcs[id];
    if (!n.alive || n.fled || n.corruption < 1 || w.flags[`cexp:${id}`]) continue;
    const exposed = NPC_IDS.some((o) => o !== id && w.npcs[o].alive && getSusp(w, o, id) >= (c.exposeSuspicion as number));
    if (!exposed) continue;
    w.flags[`cexp:${id}`] = true;
    addDanger(ctx, c.exposeDanger as number, `${cfg.npcById[id]?.name}被识破是你的人`);
    if (n.corruption >= 2) {
      newEvidence(ctx, {
        kind: "witness", text: `${cfg.npcById[id]?.name}指认：外乡人收买过我`, pointsTo: "PLAYER", origin: id, foundBy: id,
        location: n.location ?? "L1", knownBy: [id, ...NPC_IDS.filter((o) => o !== id && w.npcs[o].alive)], strength: c.ownWitness as number,
      });
    }
    n.corruption = 0;
    addEvent(w, { kind: "corrupt_exposed", actor: id, target: "PLAYER", location: n.location ?? "L1", text: `${cfg.npcById[id]?.name}被识破与外乡人有往来`, visibility: "public" });
  }
}
