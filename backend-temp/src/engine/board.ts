// 酒牌留言、借声、回声（规则书 2.6、3.4、9.2）。
//   酒牌：L3 留言酒牌 O05，玩家留匿名话，下一段起有人读到；匿名可信度 ×0.6。
//   借声：余音 1，危险值 ≥20，冷却 1 段。以某 NPC 的口吻留话，可信度 ×1.1；
//         被借声者本人读到时被识破，读过的人对玩家和被借声者的怀疑同时上升。
//   回声：余音 1，冷却 1 天。下一段，一名在场 NPC 会「自发」转述玩家上一句话。
import type { Ctx } from "../core/ctx.ts";
import { addClue, addEvent, addMemory } from "../core/log.ts";
import { getTrust } from "../core/state.ts";
import type { LocId, NpcId } from "../core/types.ts";
import { NPC_IDS } from "../core/types.ts";
import { deliverClaim, makeClaim, retellIntensity, retellWords } from "../rules/rumor.ts";
import { addSusp } from "../rules/suspicion.ts";
import { addDanger } from "../rules/town.ts";
import { done, fail, spendAp } from "./actions.ts";
import type { ActResult } from "./actions.ts";
import { distTo, inTown, watchersOfPlayer } from "./scene.ts";

function slotTick(ctx: Ctx): number {
  return (ctx.w.day - 1) * 3 + ["morning", "afternoon", "evening"].indexOf(ctx.w.slot);
}

/** 在酒牌留话。as 为空是匿名，否则是借声。 */
export function leaveBoardMessage(ctx: Ctx, subject: string, text: string, as?: NpcId): ActResult {
  const { w, cfg } = ctx;
  const b = cfg.p.board;
  if (w.player.location !== "L3") return fail("酒牌在酒馆");
  if (!text.trim()) return fail("留什么话？");
  if (subject === "PLAYER") return fail("话题对象不能是你自己");
  if (!(NPC_IDS as readonly string[]).includes(subject)) return fail("话题对象不存在");
  if (!inTown(ctx, subject as NpcId)) return fail(`${cfg.npcById[subject]?.name}已经不在镇上了，留话无从对证`);
  if (as) {
    const a = cfg.p.abilities.borrowVoice;
    if (as === subject) return fail("不能借被指控者自己的口吻");
    if (!inTown(ctx, as)) return fail(`${cfg.npcById[as]?.name}已经不在镇上了，借不了他的口吻`);
    if (w.player.danger < a.dangerMin) return fail(`危险值不足（${w.player.danger}/${a.dangerMin}）`);
    if (w.player.echo < a.echoCost) return fail(`余音不足（${w.player.echo}/${a.echoCost}）`);
    const until = w.player.cooldown["borrowVoice"] ?? -1;
    if (slotTick(ctx) < until) return fail("借声还在冷却，下一段才能再用");
  }
  if (!spendAp(ctx, b.apCost as number)) return fail("行动点不足");
  if (as) {
    w.player.echo -= cfg.p.abilities.borrowVoice.echoCost as number;
    w.player.cooldown["borrowVoice"] = slotTick(ctx) + (cfg.p.abilities.borrowVoice.cooldownSlots as number) + 1;
  }
  const claim = makeClaim(ctx, {
    kind: "accuse", subject, text, origin: as ?? "ANON", speaker: as ?? "PLAYER", location: "L3", isLie: true,
    intensity: 1,
  });
  w.player.lies.push({ claimId: claim.id, text });
  const m = { id: `B${String(w.board.length + 1).padStart(3, "0")}`, claimId: claim.id, day: w.day, slot: w.slot, readBy: [] as NpcId[], subject, text, exposed: false, ...(as ? { borrowed: as } : {}) };
  w.board.push(m);
  const watchers = watchersOfPlayer(ctx);
  // 留话时被看见：和其他可疑动作一样，目击者怀疑上升（窄口径：只有离得近的）
  const seen = watchers.filter((id) => distTo(ctx, id) <= 2);
  for (const id of seen) addSusp(ctx, id, "PLAYER", cfg.p.exposure.searchSeen as number, `board:${w.tick}`);
  if (seen.length) addDanger(ctx, cfg.p.danger.suspiciousWitnessed as number, "留话被目击");
  addEvent(w, { kind: "board_post", actor: "PLAYER", location: "L3", text: as ? `酒牌上多了一条留话（口吻像${cfg.npcById[as]?.name}）` : "酒牌上多了一条匿名留话", visibility: "private", knownBy: ["PLAYER"] });
  return done(as ? `你借${cfg.npcById[as]?.name}的口吻在酒牌留了话：「${text}」` : `你在酒牌留了匿名话：「${text}」`, { messageId: m.id, claimId: claim.id });
}

/** 段首：本段在酒馆的人读到上一段及更早的留话。借声被本人读到时识破。 */
export function readBoard(ctx: Ctx): void {
  const { w, cfg } = ctx;
  const b = cfg.p.board;
  const readers = NPC_IDS.filter((id) => w.npcs[id].alive && !w.npcs[id].fled && w.npcs[id].location === "L3");
  if (readers.length === 0) return;
  for (const m of w.board) {
    if (m.day === w.day && m.slot === w.slot) continue; // 下一段起才有人读到
    const claim = w.claims.find((c) => c.id === m.claimId);
    if (!claim) continue;
    for (const r of readers) {
      if (m.readBy.includes(r)) continue;
      m.readBy.push(r);
      if (m.borrowed === r) { expose(ctx, m, r); continue; }
      if (r === m.subject) { addMemory(w, { holder: r, kind: "heard", text: `酒牌上有人写了关于我的话：${m.text}`, speaker: "ANON", location: "L3", claimId: claim.id }); continue; }
      // 借声：按读者对被借声者的信任折算，可信度 ×1.1。匿名：origin 是 ANON，deliverClaim 取默认信任，可信度 ×0.6。
      const cred = m.borrowed ? (b.borrowedCred as number) : (b.anonymousCred as number);
      deliverClaim(ctx, claim, m.borrowed ?? "PLAYER", [r], cred);
    }
  }
}

/** 借声被识破：已读过的人对玩家和被借声者的怀疑同时上升；被借声者本人对玩家怀疑更多。 */
function expose(ctx: Ctx, m: { id: string; borrowed?: NpcId; readBy: NpcId[]; exposed: boolean; subject: string }, victim: NpcId): void {
  const { w, cfg } = ctx;
  if (m.exposed || !m.borrowed) return;
  m.exposed = true;
  const b = cfg.p.board;
  addSusp(ctx, victim, "PLAYER", cfg.p.exposure.borrowCaught as number, `borrow:${m.id}`);
  for (const r of m.readBy) {
    if (r === victim) continue;
    addSusp(ctx, r, "PLAYER", b.readerSuspicionToPlayer as number, `borrow:${m.id}`);
    addSusp(ctx, r, victim, b.readerSuspicionToLender as number, `borrowL:${m.id}`);
  }
  addDanger(ctx, cfg.p.danger.suspiciousWitnessed as number, "借声被识破");
  addMemory(w, { holder: victim, kind: "heard", text: "酒牌上有一条假冒我口吻的留话", speaker: "ANON", location: "L3", importance: 8 });
  addEvent(w, { kind: "borrow_exposed", actor: victim, location: "L3", text: `${cfg.npcById[victim]?.name}认出酒牌上的留话不是自己写的`, visibility: "present", knownBy: [victim, ...m.readBy] });
}

/** 回声：余音 1，冷却 1 天。下一段由一名在场 NPC 转述玩家上一句话。 */
export function castEcho(ctx: Ctx): ActResult {
  const { w, cfg } = ctx;
  const a = cfg.p.abilities.echo;
  if (!w.player.lastClaimId) return fail("你还没说过可以回响的话");
  if (w.player.echo < a.echoCost) return fail(`余音不足（${w.player.echo}/${a.echoCost}）`);
  const until = w.player.cooldown["echo"] ?? -1;
  if (slotTick(ctx) < until) return fail("回声还在冷却");
  w.player.echo -= a.echoCost;
  w.player.cooldown["echo"] = slotTick(ctx) + (a.cooldownDays as number) * 3;
  w.player.echoPending = w.player.lastClaimId;
  return done("你让自己的话留在了风里，下一段会有人替你说出口");
}

/** 段首触发回声：选一名在场且信任玩家 ≥ retellTrust 的 NPC，转述给同地点另一人；找不到则作废。 */
export function fireEcho(ctx: Ctx): void {
  const { w, cfg } = ctx;
  const id = w.player.echoPending;
  if (!id) return;
  w.player.echoPending = null;
  const c = w.claims.find((x) => x.id === id);
  if (!c) return;
  const need = cfg.p.echoSpell.retellTrust as number;
  const present = NPC_IDS.filter((i) => w.npcs[i].alive && !w.npcs[i].fled && w.npcs[i].location);
  for (const speaker of present) {
    if (getTrust(w, speaker, "PLAYER") < need) continue;
    const loc = w.npcs[speaker].location as LocId;
    const listeners = present.filter((o) => o !== speaker && w.npcs[o].location === loc && o !== c.subject);
    if (listeners.length === 0) continue;
    const words = retellWords(ctx, speaker, c);
    const child = makeClaim(ctx, { kind: c.kind, subject: c.subject, text: words, origin: "PLAYER", speaker, location: loc, parentId: c.id, hops: c.hops + 1, intensity: retellIntensity(ctx, speaker), isLie: c.isLie, ...(c.topic ? { topic: c.topic } : {}), ...(c.prop ? { prop: c.prop } : {}) });
    deliverClaim(ctx, child, speaker, listeners, cfg.p.rumor.borrowedCred as number);
    addMemory(w, { holder: speaker, kind: "told", text: words, speaker, location: loc, claimId: child.id });
    if (w.player.location === loc) addClue(w, `${cfg.npcById[speaker]?.name}对${cfg.npcById[listeners[0]!]?.name}说起了你说过的话`, "我看到");
    addEvent(w, { kind: "echo_retell", actor: speaker, target: listeners[0], location: loc, text: `${cfg.npcById[speaker]?.name}转述了玩家的话`, visibility: "present", knownBy: [speaker, ...listeners] });
    return;
  }
}

export function boardMessagesHere(ctx: Ctx): { id: string; text: string; day: number }[] {
  return ctx.w.board.map((m) => ({ id: m.id, text: m.text, day: m.day }));
}
