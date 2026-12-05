import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { Game } from "../src/engine/game.ts";
import { pairKey } from "../src/core/types.ts";
import type { NpcId } from "../src/core/types.ts";

const root = join(import.meta.dirname, "..");

/** 12.6 原例：D6 晚前已死 4 人（沈、贺、白、戚），只剩柳三娘和阿朔，镇民所致 4/4。 */
async function setupD6(): Promise<Game> {
  const g = await Game.start({ root, seed: 3, overrides: { "assembly.executeRatio": 0.7 } });
  while (!(g.w.day === 6 && g.w.slot === "afternoon")) { await g.chooseLocation("L1"); const r = await g.endSlot(); if (r.awaitingVote) await g.vote("弃权"); }
  await g.chooseLocation("L1");
  const src: Record<string, "镇民" | "集会"> = { N01: "镇民", N02: "镇民", N03: "集会", N04: "集会" };
  let t = 900;
  for (const id of ["N01", "N02", "N03", "N04"] as NpcId[]) {
    g.w.npcs[id].alive = false; g.w.npcs[id].location = null;
    g.w.events.push({ id: `E${t}`, tick: t++, day: 3, slot: "evening", kind: "death", actor: "SYSTEM", target: id, text: "x", visibility: "public", knownBy: [], attribution: { source: src[id]!, actionId: "T", actor: "SYSTEM", victim: id, location: "L1", result: "x" } });
  }
  return g;
}

test("12.6：集会驱逐玩家，同夜柳三娘杀阿朔，胜利计数已满足，但判 E05（处置生效 → 胜利）", async () => {
  const g = await setupD6();
  await g.endSlot(); // 进入 D6 晚上
  assert.equal(g.w.slot, "evening");
  g.w.assemblyPlan = { day: 6, attending: ["N05", "N06"], absent: [], host: "N05" };
  for (const id of ["N05", "N06"] as NpcId[]) g.w.suspicion[pairKey(id, "PLAYER")] = 80;
  g.w.evidence.push({ id: "V900", kind: "physical", text: "玩家的痕迹", pointsTo: "PLAYER", origin: "N05", foundBy: "N05", day: 6, slot: "evening", location: "L1", knownBy: ["N05", "N06"], forged: false, destroyed: false });
  g.w.npcs.N06.psyche.G = 60; g.w.flags["f03Knows"] = true;
  await g.chooseLocation("L1");
  g.w.npcs.N06.location = "L6"; g.w.npcs.N05.location = "L6";
  const r = await g.endSlot();
  assert.equal(r.awaitingVote, true);
  await g.vote("反对");
  assert.ok(g.w.result, "应已终局");
  assert.equal(g.w.result!.outcome, "失败");
  assert.equal(g.w.result!.ending, "E05");
  assert.equal(g.w.result!.victoryCountMet, true, "结算页应注明胜利计数已满足");
  assert.equal(g.w.npcs.N06.alive, false, "同夜阿朔应已死");
});

test("无人干预空跑到第 7 天晚：E06 到期失败", async () => {
  const g = await Game.start({ root, seed: 1 });
  while (!g.w.result) { await g.chooseLocation("L1"); const r = await g.endSlot(); if (r.awaitingVote) await g.vote("弃权"); }
  assert.equal(g.w.result.ending, "E06");
  assert.equal(g.w.day, 7);
});

test("玩家死亡判 E08，且排在到期失败之前", async () => {
  const g = await Game.start({ root, seed: 1 });
  g.w.player.alive = false;
  await g.chooseLocation("L1");
  await g.endSlot();
  assert.equal(g.w.result?.ending, "E08");
});
