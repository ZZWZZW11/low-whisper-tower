import { test } from "node:test";
import assert from "node:assert/strict";
import { join as pjoin } from "node:path";
import { Game } from "../src/engine/game.ts";
import type { NpcId } from "../src/core/types.ts";

const root = pjoin(import.meta.dirname, "..");

async function withTalk(): Promise<{ g: Game; id: string }> {
  const g = await Game.start({ root, seed: 11 });
  await g.chooseLocation("L1");
  // 造一场 N03→N05 的转述，两人都在广场
  g.w.npcs.N03.location = "L1"; g.w.npcs.N05.location = "L1";
  const claim = g.w.claims[0] ?? (await import("../src/rules/rumor.ts")).makeClaim(g.ctx, { kind: "accuse", subject: "N04", text: "有人想掩盖丢失", origin: "PLAYER", speaker: "PLAYER", location: "L1" });
  g.w.npcPlan.N03 = { loc: "L1", behavior: "B01", target: "N05", claimId: claim.id, reason: "测试", source: "rule" };
  const { prepareScene } = await import("../src/engine/overhear.ts");
  prepareScene(g.ctx);
  assert.equal(g.w.scene.length, 1);
  return { g, id: g.w.scene[0]!.id };
}

test("旁听：距离 >3 格不能选，且不扣 AP", async () => {
  const { g, id } = await withTalk();
  g.w.npcDist.N03 = 5; g.w.npcDist.N05 = 4;
  const ap = g.w.player.ap;
  const r = g.eavesdrop(id);
  assert.equal(r.ok, false);
  assert.equal(g.w.player.ap, ap);
});

test("旁听：1 AP，成功则看到完整对话；被发现概率 10%+5%×(3−距离)", async () => {
  const { g, id } = await withTalk();
  g.w.npcDist.N03 = 2; g.w.npcDist.N05 = 3; // 取最近 2 格 → 15%
  // 用恒定随机数验证阈值：>15% 不被发现
  g.ctx.rng.next = () => 0.16;
  const ap = g.w.player.ap;
  const r = g.eavesdrop(id);
  assert.equal(r.ok, true);
  assert.equal(g.w.player.ap, ap - 1);
  assert.equal(g.w.scene[0]!.lines.length >= 1, true);
});

test("旁听被发现：双方对玩家怀疑 +8，对话中止", async () => {
  const { g, id } = await withTalk();
  g.w.npcDist.N03 = 2; g.w.npcDist.N05 = 3;
  g.ctx.rng.next = () => 0.14; // <15% → 被发现
  const b3 = g.w.suspicion["N03>PLAYER"]!, b5 = g.w.suspicion["N05>PLAYER"]!;
  const r = g.eavesdrop(id);
  assert.equal(r.ok, false);
  assert.equal(g.w.suspicion["N03>PLAYER"]! - b3, 8);
  assert.equal(g.w.suspicion["N05>PLAYER"]! - b5, 8);
  assert.equal(g.w.npcPlan.N03!.behavior, "STAY");
});

test("加入：>2 格不能选；最多 2 轮，第 3 轮被拒", async () => {
  const { g, id } = await withTalk();
  g.w.npcDist.N03 = 3; g.w.npcDist.N05 = 3;
  assert.equal(g.join(id, "你们别信他", "N04").ok, false);
  g.w.npcDist.N03 = 1; g.w.npcDist.N05 = 2;
  assert.equal(g.join(id, "我听说戚守不对劲", "N04").ok, true);
  assert.equal(g.join(id, "真的，我亲眼看见的", "N04").ok, true);
  const third = g.join(id, "再说一句", "N04");
  assert.equal(third.ok, false);
});
