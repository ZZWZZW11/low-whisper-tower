import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { Game } from "../src/engine/game.ts";
import { fireEcho } from "../src/engine/board.ts";
import { afterEach, mock } from 'node:test';
import { fixtureReply, useModel } from './dialogueFixture.ts';
afterEach(()=>mock.restoreAll());
import { killNpc } from "../src/rules/death.ts";
import { finalizeVote } from "../src/rules/vote.ts";
import type { PendingVote } from "../src/core/types.ts";

const root = join(import.meta.dirname, "..");

async function nextSlot(g: Game): Promise<void> {
  await g.chooseLocation("L1");
  const r = await g.endSlot();
  if (r.awaitingVote) await g.vote("弃权");
}

test("酒牌：匿名留话下一段起才有人读到；非酒馆不能留", async () => {
  const g = await Game.start({ root, seed: 1 });
  await g.chooseLocation("L1");
  assert.equal(g.board("N04", "我看见戚守半夜出门").ok, false, "广场没有酒牌");
  const g2 = await Game.start({ root, seed: 1 });
  await g2.chooseLocation("L3");
  const r = g2.board("N04", "我看见戚守半夜出门");
  assert.equal(r.ok, true, r.msg);
  assert.equal(g2.w.board.length, 1);
  assert.equal(g2.w.board[0]!.readBy.length, 0, "本段没人读到");
  assert.equal(g2.w.board[0]!.borrowed, undefined);
  assert.equal(g2.w.player.ap, 2, "耗 1 AP");
  const r2 = await g2.endSlot();
  assert.equal(r2.ended, false);
  assert.ok(g2.w.board[0]!.readBy.includes("N05"), "下一段柳三娘在酒馆，读到了");
});

test("借声：危险值 ≥20、余音 ≥1，冷却 1 段；被借声者本人读到时识破，读过的人对玩家怀疑上升", async () => {
  const g = await Game.start({ root, seed: 1 });
  await g.chooseLocation("L3");
  assert.equal(g.board("N04", "x", "N03").ok, false, "危险值 10 不够");
  g.w.player.danger = 25;
  const echo0 = g.w.player.echo;
  assert.equal(g.board("N04", "戚守昨夜没当班", "N03").ok, true);
  assert.equal(g.w.player.echo, echo0 - 1);
  assert.equal(g.board("N04", "再来一条", "N03").ok, false, "同段冷却中");
  const before = g.w.suspicion["N05>PLAYER"]!;
  await nextSlot(g); // D1 下午：柳三娘读到，白芷在药铺
  assert.equal(g.w.board[0]!.exposed, false);
  await nextSlot(g); // D1 晚上：白芷到酒馆，读到「自己写的」留话
  assert.equal(g.w.board[0]!.exposed, true, "白芷本人读到，识破");
  assert.ok(g.w.suspicion["N05>PLAYER"]! > before, "读过的人对玩家怀疑上升");
});

test("回声：余音 1，冷却 1 天；下一段由信任玩家的在场 NPC 转述", async () => {
  const g = await Game.start({ root, seed: 1 });
  assert.equal(g.echo().ok, false, "没说过话");
  useModel(g);
  await g.chooseLocation("L1");
  const here = ["N03", "N04", "N06"].find((i) => g.w.npcs[i as "N03"].location === "L1") as "N03";
  await g.talk({ target: here, kind: "free", about: "N02", text: "我听说贺铁在查你", topic: "rumor" });
  const e0 = g.w.player.echo;
  assert.equal(g.echo().ok, true);
  assert.equal(g.w.player.echo, e0 - 1);
  assert.equal(g.echo().ok, false, "冷却 1 天");
  // 手工摆位后触发，避免依赖本段 NPC 站位
  g.w.npcs.N05.location = "L1"; g.w.npcs.N03.location = "L1";
  fireEcho(g.ctx);
  assert.equal(g.w.player.echoPending, null);
  assert.ok(g.w.events.some((e) => e.kind === "echo_retell"), "有人替玩家说了话");
});

test("腐化：先知软肋、先投其所好；第二种手段升到 2 级；不可腐化者拒绝", async () => {
  const g = await Game.start({ root, seed: 1 });
  await g.chooseLocation("L3");
  assert.equal((await g.corrupt("N05", "money")).ok, false, "还不知道软肋");
  useModel(g,q=>q.playerSaid==='最近有什么消息？' ? {say:'酒钱另算，消息有价。',source:'offer:N05'} : fixtureReply(q));
  await g.talk({ target: "N05", kind: "ask", text: "最近有什么消息？" });
  assert.equal((await g.corrupt("N05", "promise")).ok, false, "首次必须是对口手段（柳三娘要钱）");
  const r1 = await g.corrupt("N05", "money");
  assert.equal(r1.ok, true, r1.msg);
  assert.equal(g.w.npcs.N05.corruption, 1);
  const r2 = await g.corrupt("N05", "info");
  assert.equal(r2.ok, true, r2.msg);
  assert.equal(g.w.npcs.N05.corruption, 2);
  assert.equal((await g.corrupt("N05", "deed")).ok, false, "已是 2 级");
  const g2 = await Game.start({ root, seed: 1 });
  await g2.chooseLocation("L5");
  g2.w.flags["weak:N01"] = true; g2.w.npcs.N01.location = "L5";
  assert.equal((await g2.corrupt("N01", "money")).ok, false, "沈砚庭不可腐化");
});

test("腐化：2 级者作伪证，强度 15；暴露时危险值 +10 并生成强度 12 的指向玩家人证", async () => {
  const g = await Game.start({ root, seed: 1 });
  useModel(g);
  await g.chooseLocation("L3");
  await g.talk({ target: "N05", kind: "ask", text: "最近有什么消息？" });
  await g.corrupt("N05", "money"); // 1 AP
  g.w.player.ap = 3;
  g.w.npcs.N05.corruptionMethods.push("info"); g.w.npcs.N05.corruption = 2;
  const fw = g.falseWitness("N05", "N04", "戚守那夜不在岗");
  assert.equal(fw.ok, true, fw.msg);
  const ev = g.w.evidence.find((e) => e.text.includes("柳三娘作证"))!;
  assert.equal(ev.strength, 15);
  const d0 = g.w.player.danger;
  g.w.suspicion["N02>N05"] = 75;
  await g.endSlot();
  assert.equal(g.w.flags["cexp:N05"], true);
  assert.ok(g.w.player.danger >= d0 + 10 - 2, "危险值 +10（本段其他项另算）");
  const own = g.w.evidence.find((e) => e.pointsTo === "PLAYER" && e.origin === "N05" && e.strength === 12);
  assert.ok(own, "2 级者暴露后证词转向玩家");
  assert.equal(g.w.npcs.N05.corruption, 0);
});

test("买消息：付出价值才成交；同一时段最多计 1 次；累计 2 次", async () => {
  const g = await Game.start({ root, seed: 1 });
  useModel(g);
  await g.chooseLocation("L3");
  const r0 = await g.talk({ target: "N05", kind: "ask", text: "有消息卖吗", buy: true });
  assert.equal(g.w.player.purchases["N05"] ?? 0, 0, `没给价值不成交：${r0.msg}`);
  await g.talk({ target: "N05", kind: "ask", text: "有消息卖吗", buy: true, gift: true });
  assert.equal(g.w.player.purchases["N05"], 1);
  g.w.player.ap = 3;
  await g.talk({ target: "N05", kind: "ask", text: "再来一条", buy: true, gift: true });
  assert.equal(g.w.player.purchases["N05"], 1, "同一时段最多计 1 次");
  await g.endSlot();
  await g.chooseLocation("L3");
  await g.talk({ target: "N05", kind: "ask", text: "再来一条", buy: true, gift: true });
  assert.equal(g.w.player.purchases["N05"], 2);
});

test("处死/驱逐：NPC 定罪一律处死；玩家被定罪 60%–80% 驱逐，≥80% 处死", async () => {
  const g = await Game.start({ root, seed: 1 });
  const mk = (accused: "PLAYER" | "N04", yes: number, total: number): PendingVote => ({ accused, accuser: "N02", evidenceIds: [], votes: {}, scores: {}, yesWeight: yes, totalWeight: total });
  assert.equal(finalizeVote(g.ctx, mk("N04", 7, 10), null).kind, "处死");
  assert.equal(finalizeVote(g.ctx, mk("PLAYER", 8, 10), null).kind, "驱逐", "8/12 = 67%");
  assert.equal(finalizeVote(g.ctx, mk("PLAYER", 10, 10), null).kind, "处死", "10/12 = 83%");
  assert.equal(finalizeVote(g.ctx, mk("PLAYER", 6, 10), null).kind, "无罪", "6/12 = 50%");
});

test("亲属死亡：阿朔恐惧 +25、愧疚 +12；非亲属目击者仍是 +10", async () => {
  const g = await Game.start({ root, seed: 1 });
  const G0 = g.w.npcs.N06.psyche.G, F0 = g.w.npcs.N06.psyche.F;
  const G1 = g.w.npcs.N03.psyche.G;
  g.w.npcs.N03.location = "L1";
  killNpc(g.ctx, { victim: "N04", source: "镇民", actionId: "T", actor: "N02", location: "L1", result: "x", text: "x", witnesses: ["N03", "N06"] });
  assert.equal(g.w.npcs.N06.psyche.G, G0 + 12);
  assert.equal(g.w.npcs.N06.psyche.F, F0 + 25);
  assert.equal(g.w.npcs.N03.psyche.G, G1 + 10);
});

test("随机事件：每天最多 1 个，跑满一局出现过，且不早于第 2 天", async () => {
  let total = 0;
  for (const seed of [1, 2, 3, 4, 5]) {
    const g = await Game.start({ root, seed });
    while (!g.w.result) { await nextSlot(g); }
    const evs = g.w.events.filter((e) => e.kind === "random_event");
    const days = evs.map((e) => e.day);
    assert.equal(new Set(days).size, days.length, "同一天不超过 1 个");
    assert.ok(days.every((d) => d >= 2));
    total += evs.length;
  }
  assert.ok(total > 0, "5 局里至少出现一次");
});

test("倾听心声：按第一人称分行，处理计划和愧疚阈值", async () => {
  const g = await Game.start({ root, seed: 1 });
  await g.chooseLocation("L1");
  g.w.npcs.N03.location = "L1";
  mock.method(g.ctx.rng, "chance", () => false);
  const hear = (reason: string, guilt: number) => {
    g.w.player.ap = 3;
    g.w.player.echo = 2;
    g.w.npcs.N03.psyche.G = guilt;
    g.w.npcPlan.N03 = { loc: "L1", behavior: "STAY", reason, source: "rule" };
    return g.listen("N03").msg.split("的心声：")[1];
  };
  for (const key of Object.keys(g.w.suspicion)) if (key.startsWith("N03>")) g.w.suspicion[key] = 0;
  assert.equal(hear("日程", 49), "钥匙是被人偷走的\n我打算：照常过日子");
  assert.equal(hear("日程（改道地点关闭）", 49), "钥匙是被人偷走的\n我打算：照常过日子");
  g.w.suspicion["N03>N04"] = 30;
  assert.equal(hear("查证：去找N04和N02", 49), "戚守不对劲\n我打算：去找戚守和贺铁");
  assert.equal(hear("夜里去找阿朔", 50), `戚守不对劲\n我打算：夜里去找阿朔\n${g.ctx.cfg.content.secretBubbles.N03}`);
  assert.equal(hear("出席集会", 49), "戚守不对劲\n我打算：出席集会");
});
