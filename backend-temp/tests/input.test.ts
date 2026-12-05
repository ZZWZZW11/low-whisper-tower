// 输入校验：编号、文本长度、证据归属、地点、枚举。
// 每条拒绝都要断言「没扣行动点、没改世界」，并配一条合法输入的对照，防止校验过严。
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { Game } from "../src/engine/game.ts";
import type { NpcId, PendingVote } from "../src/core/types.ts";
import { NPC_IDS } from "../src/core/types.ts";
import { useModel } from './dialogueFixture.ts';
import { afterEach, mock } from 'node:test';
afterEach(()=>mock.restoreAll());

const root = join(import.meta.dirname, "..");
const BAD = "N99" as NpcId;

async function at(loc: "L1" | "L3", seed = 1): Promise<Game> {
  const g = await Game.start({ root, seed });
  await g.chooseLocation(loc);
  useModel(g);
  return g;
}

function whoIsHere(g: Game): NpcId {
  return NPC_IDS.find((i) => g.w.npcs[i].alive && g.w.npcs[i].location === g.w.player.location)!;
}

/** 一次被拒绝的行动不该改动的东西。 */
function snap(g: Game): string {
  const w = g.w;
  return JSON.stringify({
    ap: w.player.ap, echo: w.player.echo, danger: w.player.danger, cooldown: w.player.cooldown, lies: w.player.lies.length,
    board: w.board.length, claims: w.claims.length, evidence: w.evidence.length, memories: w.memories.length,
    susp: w.suspicion, flags: w.flags,
  });
}

test("酒牌借声：借声对象必须是镇上活着的人；被拒绝时不扣 AP 和余音，也不留话", async () => {
  const g = await at("L3");
  g.w.player.danger = 30;
  const before = snap(g);
  assert.equal(g.board("N04", "测试", BAD).ok, false, "不存在的编号");
  g.w.npcs.N03.alive = false;
  assert.equal(g.board("N04", "测试", "N03").ok, false, "已死");
  g.w.npcs.N03.alive = true; g.w.npcs.N03.fled = true;
  assert.equal(g.board("N04", "测试", "N03").ok, false, "已逃");
  g.w.npcs.N03.fled = false;
  assert.equal(snap(g), before);
  assert.equal(g.w.board.length, 0);
  assert.equal(g.board("N04", "测试", "N03").ok, true, "对照：活着的人可以借");
  assert.equal(g.w.board[0]!.borrowed, "N03");
});

test("酒牌：话题对象已死或已逃不能留话", async () => {
  const g = await at("L3");
  const before = snap(g);
  g.w.npcs.N04.alive = false;
  const r1 = g.board("N04", "测试");
  assert.equal(r1.ok, false);
  assert.match(r1.msg, /戚守/);
  g.w.npcs.N04.alive = true; g.w.npcs.N04.fled = true;
  assert.equal(g.board("N04", "测试").ok, false);
  g.w.npcs.N04.fled = false;
  assert.equal(snap(g), before);
  assert.equal(g.board("N04", "测试").ok, true, "对照：活着的人可以被指控");
});

test("作伪证：指向的人必须在镇上；不存在的编号、已死、已逃都拒绝，且不占当日名额", async () => {
  const g = await at("L3");
  g.w.npcs.N05.corruption = 2; g.w.npcs.N05.location = "L3";
  const before = snap(g);
  assert.equal(g.falseWitness("N05", BAD, "测试").ok, false, "不存在的编号");
  g.w.npcs.N04.alive = false;
  assert.equal(g.falseWitness("N05", "N04", "测试").ok, false, "已死");
  g.w.npcs.N04.alive = true; g.w.npcs.N04.fled = true;
  assert.equal(g.falseWitness("N05", "N04", "测试").ok, false, "已逃");
  g.w.npcs.N04.fled = false;
  assert.equal(snap(g), before);
  assert.equal(g.falseWitness("N05", "N04", "戚守那夜不在岗").ok, true, "对照：活着的人可以被指证");
});

test("文本长度：刚好上限可以，多 1 个字拒绝且不扣 AP（上限取自配置）", async () => {
  const g = await at("L1");
  const max = g.ctx.cfg.p.input.maxTextLen as number;
  const id = whoIsHere(g);
  const before = snap(g);
  const r = await g.talk({ target: id, kind: "free", text: "啊".repeat(max + 1) });
  assert.equal(r.ok, false);
  assert.ok(!r.msg.includes("啊"), "错误信息不回显玩家输入");
  assert.equal(snap(g), before);
  assert.equal((await g.talk({ target: id, kind: "free", text: "啊".repeat(max) })).ok, true);
});

test("未知编号：所有带 NPC 编号的入口都返回失败，不抛异常，夜里断弦也一样", async () => {
  const g = await at("L1");
  const before = snap(g);
  assert.equal(g.listen(BAD).ok, false);
  assert.equal(g.sever(BAD).ok, false);
  assert.equal((await g.corrupt(BAD, "money")).ok, false);
  assert.equal(g.forge(BAD, "x").ok, false);
  assert.equal(g.falseWitness(BAD, "N02", "x").ok, false);
  assert.equal((await g.talk({ target: BAD, kind: "free", text: "x" })).ok, false);
  assert.equal((await g.talk({ target: whoIsHere(g), kind: "free", text: "x", about: BAD })).ok, false);
  assert.equal(g.join("S9", "x", BAD).ok, false);
  assert.equal(snap(g), before);

  const n = await Game.start({ root, seed: 1 });
  n.w.slot = "evening"; n.w.player.danger = 60; n.w.player.echo = 5;
  await n.chooseLocation("L1");
  assert.doesNotThrow(() => n.sever(BAD));
  assert.equal(n.sever(BAD).ok, false);
  assert.equal(n.w.player.echo, 5, "非法编号不扣余音");
  assert.equal(n.w.player.severUsedTonight, false, "非法编号不占当晚名额");
});

test("证据：出示或销毁玩家不持有的证据被拒绝，不改怀疑也不销毁", async () => {
  const g = await at("L1");
  const id = whoIsHere(g);
  const secret = { id: "V900", kind: "physical" as const, text: "只有柳三娘知道的物证", pointsTo: "N01" as NpcId, origin: "N05" as NpcId, foundBy: "N05" as NpcId, day: 1, slot: "morning" as const, location: "L3" as const, knownBy: ["N05" as NpcId], forged: false, destroyed: false };
  g.w.evidence.push(secret);
  const before = snap(g);
  const r = await g.talk({ target: id, kind: "free", about: "N01", text: "你看这个", evidenceId: "V900" });
  assert.equal(r.ok, false);
  assert.equal(g.destroy("V900").ok, false);
  assert.equal(g.destroy("V不存在").ok, false);
  assert.equal(snap(g), before);
  assert.equal(secret.destroyed, false);
  assert.deepEqual(secret.knownBy, ["N05"], "没有因为出示而泄露给别人");

  secret.knownBy.push("PLAYER" as never);
  const ok = await g.talk({ target: id, kind: "free", about: "N01", text: "你看这个", evidenceId: "V900" });
  assert.equal(ok.ok, true, ok.msg);
});

test("地点：原型链上的键（constructor、__proto__、toString）和不存在的编号都不能选", async () => {
  for (const loc of ["constructor", "__proto__", "toString", "hasOwnProperty", "L9", ""]) {
    const g = await Game.start({ root, seed: 1 });
    const r = await g.chooseLocation(loc as "L1");
    assert.equal(r.ok, false, `${loc} 应被拒绝`);
    assert.equal(g.w.phase, "choose_location");
    assert.equal(g.w.player.location, "L1", "位置没被改写");
  }
});

test("枚举：谈话类型、钥匙处理方式、表态选项非法时不执行任何分支", async () => {
  const g = await at("L1");
  const id = whoIsHere(g);
  const before = snap(g);
  assert.equal((await g.talk({ target: id, kind: "bogus" as "free", text: "x" })).ok, false);
  assert.equal(snap(g), before);

  // 钥匙在手、阿朔在场时，非法 how 不能被当成「交给阿朔」
  const k = await Game.start({ root, seed: 1 });
  k.w.keyHolder = "PLAYER";
  await k.chooseLocation("L1");
  k.w.npcs.N06.location = "L1";
  assert.equal(k.handle("O08", "bogus" as "take").ok, false);
  assert.equal(k.w.keyHolder, "PLAYER");
  assert.equal(k.w.npcs.N06.corruption, 0);

  // 表态：待表态的议程在非法选项下保持原样
  const v = await Game.start({ root, seed: 1 });
  const pv: PendingVote = { accused: "N04", accuser: "N02", evidenceIds: [], votes: {}, scores: {}, yesWeight: 3, totalWeight: 5 };
  v.w.phase = "assembly_vote";
  v.w.assembly = { pending: pv } as never;
  const r = await v.vote("乱投" as "赞成");
  assert.equal(r.ok, false);
  const pendingNow = () => v.w.assembly?.pending; // 闭包读取，避免 TS 把赋值后的 assembly 收窄成 never
  assert.equal(v.w.phase, "assembly_vote");
  assert.equal(pendingNow(), pv);
  assert.ok(!v.w.result);
});

test("对话可以提已故者，但不给死人加怀疑；对活人照常加", async () => {
  const g = await at("L1");
  const id = whoIsHere(g);
  const dead = NPC_IDS.find((i) => i !== id && i !== "N01")!;
  const alive = NPC_IDS.find((i) => i !== id && i !== dead)!;
  g.w.npcs[dead].alive = false;
  const before = JSON.stringify(Object.entries(g.w.suspicion).filter(([k]) => k.endsWith(`>${dead}`)));
  const r = await g.talk({ target: id, kind: "free", about: dead, text: "他有问题" });
  assert.equal(r.ok, true, "话可以说");
  assert.equal(JSON.stringify(Object.entries(g.w.suspicion).filter(([k]) => k.endsWith(`>${dead}`))), before, "死者身上的怀疑没动");
  assert.ok(!/怀疑 \+/.test(r.msg), "结算提示里没有给死者加怀疑");
  const s0 = g.w.suspicion[`${id}>${alive}`] ?? 10;
  g.w.player.ap = 3;
  await g.talk({ target: id, kind: "free", about: alive, text: "他有问题", topic: "rumor" });
  assert.ok((g.w.suspicion[`${id}>${alive}`] ?? 10) > s0, "对照：对活人照常加");
});

test("逃亡者仍算存活：怀疑照常累加", async () => {
  const g = await at("L1");
  const id = whoIsHere(g);
  const gone = NPC_IDS.find((i) => i !== id)!;
  g.w.npcs[gone].fled = true;
  const s0 = g.w.suspicion[`${id}>${gone}`] ?? 10;
  await g.talk({ target: id, kind: "free", about: gone, text: "他有问题", topic: "rumor" });
  assert.ok((g.w.suspicion[`${id}>${gone}`] ?? 10) > s0);
});

test("小镇指标只取活人：死者身上的怀疑值不进 S、不进「最被怀疑者」", async () => {
  const { townSuspicion } = await import("../src/rules/town.ts");
  const { mostSuspected } = await import("../src/rules/suspicion.ts");
  const g = await Game.start({ root, seed: 1 });
  // 给死者身上塞满极端的怀疑值，指标不该有任何变化
  g.w.npcs.N04.alive = false;
  const s1 = townSuspicion(g.ctx);
  for (const o of NPC_IDS) if (o !== "N04") { g.w.suspicion[`${o}>N04`] = 100; g.w.suspicion[`N04>${o}`] = 100; }
  assert.equal(townSuspicion(g.ctx), s1, "死者的怀疑值（无论是对他还是他对别人）不改变 S");
  assert.notEqual(mostSuspected(g.ctx)?.id, "N04", "死者不会成为最被怀疑者");
});
