// 流程防护：结算期间加锁、没选地点不能结束本段、钥匙「藏起来」状态。
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { Game } from "../src/engine/game.ts";
import { NPC_IDS } from "../src/core/types.ts";
import { useModel } from './dialogueFixture.ts';

const root = join(import.meta.dirname, "..");
const stamp = (g: Game) => `${g.w.day}${g.w.slot}`;

test("没选地点不能结束本段：不推进时间，也不结算", async () => {
  const g = await Game.start({ root, seed: 1 });
  const t0 = stamp(g);
  const r = await g.endSlot();
  assert.equal(r.ok, false);
  assert.equal(r.ended, false);
  assert.equal(stamp(g), t0);
  assert.equal(g.w.phase, "choose_location");
  await g.chooseLocation("L1");
  assert.equal((await g.endSlot()).ended, false);
  assert.notEqual(stamp(g), t0, "对照：选了地点后可以正常推进");
});

test("并发结束本段：只推进一段，第二个请求被拒绝", async () => {
  const g = await Game.start({ root, seed: 1 });
  await g.chooseLocation("L1");
  const [a, b] = await Promise.all([g.endSlot(), g.endSlot()]);
  assert.equal(g.w.slot, "afternoon", "只走了一段");
  assert.equal([a, b].filter((r) => r.ok === false).length, 1, "恰好一个被拒绝");
  assert.match([a, b].find((r) => r.ok === false)!.msg!, /还在结算/);
  assert.equal(g.w.phase, "choose_location");
});

test("结算期间不能选地点；结算完才能选", async () => {
  const g = await Game.start({ root, seed: 1 });
  await g.chooseLocation("L1");
  const p = g.endSlot();
  const c = await g.chooseLocation("L3");
  await p;
  assert.equal(c.ok, false);
  assert.match(c.msg, /还在结算/);
  assert.equal(g.w.phase, "choose_location", "新一段等玩家自己选址");
  assert.equal((await g.chooseLocation("L3")).ok, true);
});

test("对话进行中结束本段被拒绝，对话本身不受影响", async () => {
  const g = await Game.start({ root, seed: 1 });
  await g.chooseLocation("L1");
  const id = NPC_IDS.find((i) => g.w.npcs[i].location === "L1")!;
  const transport=useModel(g);
  const t0 = stamp(g);
  const [talk, end] = await Promise.all([g.talk({ target: id, kind: "free", text: "你好" }), g.endSlot()]);
  assert.equal(talk.ok, true);
  transport.mock.restore(); g.rt.mode='fake';
  assert.equal(end.ok, false);
  assert.equal(stamp(g), t0, "对话期间没有被推进");
  // 锁在异常时也要放开
  assert.equal((await g.endSlot()).ok, undefined, "对照：对话结束后可以正常结束本段");
});

test("藏钥匙：不能重复藏（不重复扣 AP）；交出去之后不再每日恐慌", async () => {
  const g = await Game.start({ root, seed: 1 });
  g.w.keyHolder = "PLAYER";
  await g.chooseLocation("L1");
  const ap0 = g.w.player.ap;
  assert.equal(g.handle("KEY", "hide").ok, true);
  assert.equal(g.handle("KEY", "hide").ok, false, "已经藏着");
  assert.equal(g.w.player.ap, ap0 - 1, "只扣了一次");

  g.w.npcs.N01.location = "L1";
  assert.equal(g.handle("KEY", "give_mayor").ok, true);
  assert.equal(g.w.flags["keyHidden"], false, "交出去后不再是「藏着」");
  assert.equal(g.w.keyHolder, "N01");
});
