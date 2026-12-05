import { test } from "node:test";
import assert from "node:assert/strict";
import { Game } from "../src/engine/game.ts";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");

/** 空跑到 D3 下午结束、D3 晚上开段前，再设定前置条件（戚守已处决、阿朔愧疚 ≥60）。 */
async function toD3Evening(): Promise<Game> {
  const g = await Game.start({ root, seed: 7 });
  while (!(g.w.day === 3 && g.w.slot === "afternoon")) {
    await g.chooseLocation("L1");
    await g.endSlot();
  }
  await g.chooseLocation("L1");
  g.w.npcs.N04.alive = false;
  g.w.npcs.N06.psyche.G = 60;
  await g.endSlot(); // 进入 D3 晚上，开段时 learnConfession 与选址会读到条件
  return g;
}

test("F03：四项条件齐备，柳三娘夜里去找阿朔并成功，没有失败路径", async () => {
  const g = await toD3Evening();
  assert.equal(g.w.slot, "evening");
  await g.chooseLocation("L1"); // 玩家不在阿朔所在的磨坊
  assert.equal(g.w.npcs.N06.location, "L6");
  assert.equal(g.w.npcs.N05.location, "L6");
  await g.endSlot();
  assert.equal(g.w.npcs.N06.alive, false);
  const ev = g.w.events.find((e) => e.kind === "death" && e.target === "N06");
  assert.equal(ev?.attribution?.actionId, "F03");
  assert.equal(ev?.attribution?.source, "镇民");
});

test("F03：玩家在场算第三者，不动手", async () => {
  const g = await toD3Evening();
  const r = await g.chooseLocation("L6");
  assert.equal(r.ok, true);
  await g.endSlot();
  assert.equal(g.w.npcs.N06.alive, true);
});

test("F03：阿朔愧疚不足 60 时不触发", async () => {
  const g = await toD3Evening();
  g.w.npcs.N06.psyche.G = 55;
  g.w.flags["f03Knows"] = false;
  await g.chooseLocation("L1");
  await g.endSlot();
  assert.equal(g.w.npcs.N06.alive, true);
});
