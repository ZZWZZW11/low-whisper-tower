// 玩家行动 A02、A04、A05、A06、A07、A08（规则书 3.3、3.4、3.5、8.5、6.4）。
// 每个函数返回 {ok, msg}，失败不改世界（除了规则明确要扣的）。
import type { Ctx } from "../core/ctx.ts";
import { addClue, addEvent } from "../core/log.ts";
import { NPC_IDS } from "../core/types.ts";
import { getSusp } from "../core/state.ts";
import type { Actor, LocId, NpcId } from "../core/types.ts";
import { newEvidence } from "../rules/evidence.ts";
import { addPsyche } from "../rules/psyche.ts";
import { addSusp } from "../rules/suspicion.ts";
import { addDanger } from "../rules/town.ts";
import { bubbleAt } from "./bubble.ts";
import { distTo, inTown, npcsHere, watchersOfPlayer } from "./scene.ts";
import { grant } from "./corrupt.ts";
import { ledgerAccess, current } from './social.ts';

export interface ActResult {
  ok: boolean;
  msg: string;
  data?: Record<string, unknown>;
}
export const fail = (msg: string): ActResult => ({ ok: false, msg });
export const done = (msg: string, data?: Record<string, unknown>): ActResult => (data ? { ok: true, msg, data } : { ok: true, msg });

export function spendAp(ctx: Ctx, n: number): boolean {
  if (ctx.w.player.ap < n) return false;
  ctx.w.player.ap -= n;
  return true;
}

/** 玩家做了可疑动作被看见：目击者对玩家怀疑增加，危险值 +6。躲在磨坊暗处免。 */
export function suspiciousSeen(ctx: Ctx, base: number, why: string): NpcId[] {
  const { cfg, w } = ctx;
  const watchers = watchersOfPlayer(ctx).filter((id) => distTo(ctx, id) <= (cfg.p.dialogue.talkRange as number) + 3);
  if (watchers.length === 0) return [];
  const extra = w.player.location === "L4" ? (cfg.p.exposure.violenceLoc as number) : 0;
  for (const id of watchers) addSusp(ctx, id, "PLAYER", base + extra, `seen:${w.tick}`);
  addDanger(ctx, cfg.p.danger.suspiciousWitnessed as number, `${why}被目击`);
  return watchers;
}

/** A02 观察：取当前场景里一条未发现的线索，或一个气泡碎片。 */
export function observe(ctx: Ctx): ActResult {
  const { w, cfg } = ctx;
  const loc = w.player.location as LocId;
  if (!spendAp(ctx, cfg.p.actionsCost.observe)) return fail("行动点不足");
  w.flags[`fieldSite:${loc}`] = true;
  const here = npcsHere(ctx);
  const clue = cfg.content.clues.find((k) => k.loc === loc && k.when === "observe" && w.clueState[k.id] === "present");
  if (clue) {
    w.clueState[clue.id] = "found";
    if (clue.kind === "info") {
      addClue(w, clue.text, "我看到");
      return done(`你注意到：${clue.text}`, { clueId: clue.id });
    }
    const ev = newEvidence(ctx, {
      kind: clue.kind as "physical" | "witness" | "hearsay", text: clue.text, pointsTo: clue.pointsTo, origin: "PLAYER",
      foundBy: "PLAYER", location: loc, clueId: clue.id,
      ...(clue.topic ? { topic: clue.topic } : {}), ...(clue.refutes ? { refutes: clue.refutes } : {}),
    });
    addClue(w, clue.text, "我看到");
    for (const [nid, d] of Object.entries(clue.reaction ?? {})) if (w.npcs[nid as NpcId].alive) addPsyche(ctx, nid as NpcId, d);
    return done(`你发现：${clue.text}（证据 ${ev.id}）`, { evidenceId: ev.id });
  }
  if (here.length > 0) {
    const pick = here[w.tick % here.length]!;
    const b = bubbleAt(ctx, pick, distTo(ctx, pick));
    if (b.detail === "full") w.flags[`weak:${pick}`] = true;
    return done(`你观察 ${cfg.npcById[pick]?.name}：${b.detail === "icon" ? "（太远，只看到神情）" : b.text}`);
  }
  return done("这里没有新的发现。");
}

/** A04 搜查：对物件，2 AP，附近无人注视才安全；被撞见危险值 +4，目击者怀疑 +6。 */
export function search(ctx: Ctx, objId: string): ActResult {
  const { w, cfg } = ctx;
  const loc = w.player.location as LocId;
  const obj = cfg.world.objects.find((o: { id: string }) => o.id === objId);
  if (!obj || obj.location !== loc) return fail("这里没有那件东西");
  const cost = obj.searchCost ?? cfg.p.actionsCost.search;
  if (w.player.ap < cost) return fail("行动点不足");
  const watchers = watchersOfPlayer(ctx).filter((id) => distTo(ctx, id) <= 3);
  const authorized=objId==='O07' ? ledgerAccess(ctx):undefined;
  if (!authorized && objId === "O07" && w.npcs.N01.alive && w.npcs.N01.location === "L5") {
    spendAp(ctx, cost);
    addDanger(ctx, cfg.p.danger.searchOrForgeFail as number, "搜查账本失败");
    return fail("沈砚庭在场，你没能翻动账本");
  }
  spendAp(ctx, cost);
  if (!authorized && watchers.length > 0) {
    suspiciousSeen(ctx, cfg.p.exposure.searchSeen as number, "搜查");
    addDanger(ctx, cfg.p.danger.searchOrForgeFail as number, "搜查被撞见");
    return fail(`有人盯着你（${watchers.map((i) => cfg.npcById[i]?.name).join("、")}），搜查被打断`);
  }
  const clue = cfg.content.clues.find((k) => k.loc === loc && k.when === `search:${objId}` && w.clueState[k.id] === "present");
  if (!clue) return done("你翻了翻，没有新的发现。");
  if(authorized) current(ctx,authorized,'ledger')!.status='kept';
  w.flags[`fieldSite:${loc}`] = true;
  w.clueState[clue.id] = "found";
  const ev = newEvidence(ctx, {
    kind: clue.kind as "physical" | "witness" | "hearsay", text: clue.text, pointsTo: clue.pointsTo, origin: "PLAYER",
    foundBy: "PLAYER", location: loc, clueId: clue.id,
      ...(clue.topic ? { topic: clue.topic } : {}), ...(clue.refutes ? { refutes: clue.refutes } : {}),
  });
  addClue(w, clue.text, "我看到");
  return done(`你找到：${clue.text}（证据 ${ev.id}）`, { evidenceId: ev.id });
}

/** A06 伪造：2 AP + 余音 1。成功率 70% − 在场目击者数 ×20%。失败留下「伪造痕迹」物证。 */
export function forge(ctx: Ctx, pointsTo: NpcId, text: string): ActResult {
  const { w, cfg, rng } = ctx;
  const f = cfg.p.forge;
  if (!text.trim()) return fail("要伪造什么？");
  if (!inTown(ctx, pointsTo)) return fail(`${cfg.npcById[pointsTo]?.name}已经不在镇上了，伪造的东西指不到他身上`);
  if (w.player.ap < cfg.p.actionsCost.forge) return fail("行动点不足");
  if (w.player.echo < 1) return fail("余音不足");
  spendAp(ctx, cfg.p.actionsCost.forge);
  w.player.echo -= 1;
  const witnesses = watchersOfPlayer(ctx);
  const rate = Math.max(0, (f.baseRate as number) - witnesses.length * (f.perWitness as number));
  if (rng.chance(rate)) {
    const ev = newEvidence(ctx, { kind: "physical", text, pointsTo, origin: "PLAYER", foundBy: "PLAYER", location: w.player.location as LocId, forged: true });
    addClue(w, `（伪造）${text}`, "我推测");
    return done(`伪造成功（证据 ${ev.id}）`, { evidenceId: ev.id });
  }
  addDanger(ctx, cfg.p.danger.searchOrForgeFail as number, "伪造失败");
  for (const id of witnesses) addSusp(ctx, id, "PLAYER", f.failSuspicion as number, `forge:${w.tick}`);
  newEvidence(ctx, { kind: "physical", text: "伪造痕迹", pointsTo: "PLAYER", origin: "PLAYER", foundBy: witnesses[0] ?? "PLAYER", location: w.player.location as LocId, knownBy: witnesses });
  return fail("伪造失败，留下了痕迹");
}

/** 销毁证据：1 AP，成功率 80%，目击风险同伪造。 */
export function destroyEvidence(ctx: Ctx, evId: string): ActResult {
  const { w, cfg, rng } = ctx;
  const ev = w.evidence.find((e) => e.id === evId);
  if (!ev || ev.destroyed) return fail("没有这条证据");
  if (!spendAp(ctx, cfg.p.actionsCost.destroy)) return fail("行动点不足");
  const witnesses = watchersOfPlayer(ctx);
  if (rng.chance(cfg.p.forge.destroyRate as number)) {
    ev.destroyed = true;
    return done(`证据 ${evId} 已销毁`);
  }
  for (const id of witnesses) addSusp(ctx, id, "PLAYER", cfg.p.forge.failSuspicion as number, `destroy:${w.tick}`);
  addDanger(ctx, cfg.p.danger.searchOrForgeFail as number, "销毁失败");
  return fail("销毁失败，被人看见了");
}

/** A07 倾听：1 AP + 余音 1。被察觉概率 = 10% + 对玩家怀疑÷2 + 本段次数×5%，上限 60%。 */
export function listen(ctx: Ctx, id: NpcId): ActResult {
  const { w, cfg, rng } = ctx;
  const wp = cfg.p.whisper;
  if (!npcsHere(ctx).includes(id)) return fail("对方不在这里");
  if (w.player.ap < cfg.p.actionsCost.listen) return fail("行动点不足");
  if (w.player.echo < 1) return fail("余音不足");
  spendAp(ctx, cfg.p.actionsCost.listen);
  w.player.echo -= 1;
  const rate = Math.min(wp.listenCap, wp.listenBase + (getSusp(w, id, "PLAYER") * wp.listenPerSuspicion) / 100 + w.player.listensThisSlot * wp.listenPerUse);
  w.player.listensThisSlot += 1;
  if (rng.chance(rate)) {
    addSusp(ctx, id, "PLAYER", wp.caughtSuspicion, `caught:${w.tick}`);
    addPsyche(ctx, id, { F: wp.caughtFear });
    if (id === "N02") {
      newEvidence(ctx, { kind: "witness", text: "他在偷听我", pointsTo: "PLAYER", origin: "N02", foundBy: "N02", location: w.player.location as LocId, knownBy: ["N02"] });
    }
    return { ok: false, msg: `${cfg.npcById[id]?.name}察觉了你的倾听`, data: { caught: true } };
  }
  const { line, target } = beliefLine(ctx, id);
  const heard = w.player.heardDoubts ??= {};
  if (target) heard[id] = target; else delete heard[id];
  addClue(w, `心声｜${line}`, "我看到");
  w.flags[`weak:${id}`] = true;
  return done(`你听到${cfg.npcById[id]!.name}的心声：${line}`);
}

function beliefLine(ctx: Ctx, id: NpcId): {line:string; target?:Actor} {
  const { w, cfg } = ctx;
  const n = w.npcs[id];
  const top = [...Object.entries(w.suspicion)].filter(([k]) => {
    if (!k.startsWith(`${id}>`)) return false;
    const t = k.split(">")[1] as string;
    return t === "PLAYER" || w.npcs[t as NpcId]?.alive !== false;
  }).sort((a, b) => b[1] - a[1])[0];
  const target = top && top[1] >= 30 ? top[0].split('>')[1] as Actor : undefined;
  const thinks = target ? `${cfg.npcById[target]?.name ?? '外乡人'}不对劲` : '钥匙是被人偷走的';
  const secret = cfg.content.secretBubbles[id] ?? "";
  const reason = w.npcPlan[id]?.reason;
  const action = !reason || reason.startsWith('日程') ? '照常过日子' : reason
    .replace(/^[^：]+：/, '')
    .replace(/N0[1-6]/g, (npcId) => cfg.npcById[npcId as NpcId]?.name ?? npcId);
  const lines = [thinks, `我打算：${action}`];
  if (n.psyche.G >= 50) lines.push(secret);
  return { line: lines.join('\n'), target };
}

/**
 * A05 动物件，1 AP。落地的三件事（规则书 2.6、第 18 块「钟的主线」）：
 *  take：在 L6 从 O08 暗格取走钥匙；
 *  give_mayor / give_shao：把钥匙交给沈砚庭或阿朔（对方须在场且活着）；
 *  hide：把钥匙藏起来，钟继续停摆，每天恐慌 +2。
 */
export function handleObject(ctx: Ctx, objId: string, how: "take" | "give_mayor" | "give_shao" | "hide"): ActResult {
  const { w, cfg } = ctx;
  const k = cfg.p.key;
  const loc = w.player.location as LocId;
  if (how === "take") {
    if (objId !== "O08" || loc !== "L6") return fail("这里没有可取的东西");
    if (w.keyHolder !== "O08") return fail("暗格已经空了");
    if (!spendAp(ctx, cfg.p.actionsCost.search)) return fail("行动点不足");
    if (w.npcs.N06.alive && w.npcs.N06.location === "L6") {
      const watchers = watchersOfPlayer(ctx).filter((i) => i === "N06");
      for (const id of watchers) addSusp(ctx, id, "PLAYER", cfg.p.exposure.searchSeen as number, `seen:${w.tick}`);
      addDanger(ctx, cfg.p.danger.suspiciousWitnessed as number, "取钥匙被阿朔撞见");
    }
    w.keyHolder = "PLAYER";
    addClue(w, "你从水车暗格取走了钥匙", "我看到");
    addEvent(w, { kind: "key_taken", actor: "PLAYER", location: "L6", text: "钥匙从水车暗格被取走", visibility: "private", knownBy: ["PLAYER"] });
    return done("你拿到了钥匙");
  }
  if (w.keyHolder !== "PLAYER") return fail("钥匙不在你手里");
  if (how === "hide") {
    if (w.flags["keyHidden"]) return fail("钥匙已经藏起来了");
    if (!spendAp(ctx, 1)) return fail("行动点不足");
    w.flags["keyHidden"] = true;
    return done("你把钥匙藏了起来，钟会继续停摆");
  }
  const who: NpcId = how === "give_mayor" ? "N01" : "N06";
  if (!w.npcs[who].alive || w.npcs[who].location !== loc) return fail("他不在这里");
  if (!spendAp(ctx, 1)) return fail("行动点不足");
  w.keyHolder = who;
  w.flags["keyHidden"] = false; // 钥匙交出去了，不再「藏着」：每日恐慌 +2 随之停止
  if (how === "give_mayor") {
    w.clockFixed = true;
    w.flags["keyHandedTo"] = "N01";
    for (const id of NPC_IDS) if (w.npcs[id].alive) addPsyche(ctx, id, { F: k.toMayor.fearAll });
    addPsyche(ctx, "N06", { F: k.toMayor.shaoFear });
    for (const id of ["N06", "N05"] as NpcId[]) if (w.npcs[id].alive) addPsyche(ctx, id, { F: k.bellFixedFear });
    w.pendingAnnouncements.push("钟修好了，暮钟恢复长鸣。");
    return done("钥匙交给了沈砚庭，钟声响了起来");
  }
  w.flags["keyHandedTo"] = "N06";
  w.trust["N06>PLAYER"] = Math.min(100, (w.trust["N06>PLAYER"] ?? 50) + k.toShao.trust);
  if (cfg.p.corruption.enabled && !w.npcs.N06.corruptionMethods.includes("deed")) grant(ctx, "N06", "deed");
  return done("钥匙交给了阿朔，他看你的眼神变了");
}
