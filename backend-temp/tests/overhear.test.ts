import { test } from "node:test";
import assert from "node:assert/strict";
import { join as pjoin } from "node:path";
import { Game } from "../src/engine/game.ts";
import type { NpcId } from "../src/core/types.ts";

const root = pjoin(import.meta.dirname, "..");

test('旁听和后续记忆一致：白芷引用修钟匠，不会自称修钟匠', async () => {
  const { makeClaim, retellWords } = await import('../src/rules/rumor.ts');
  const { prepareScene } = await import('../src/engine/overhear.ts');
  const { resolveBehaviors } = await import('../src/engine/npc.ts');
  const g = await Game.start({ root, seed: 11 });
  await g.chooseLocation('L1');
  const text = '我是外乡修钟匠，我刚到镇上。';
  const claim = makeClaim(g.ctx, {kind:'info', subject:'N04', text, origin:'PLAYER', speaker:'PLAYER', location:'L1'});
  g.w.npcs.N03.location = g.w.npcs.N05.location = 'L1';
  g.w.npcPlan.N03 = {loc:'L1',behavior:'B01',target:'N05',claimId:claim.id,reason:'测试',source:'rule'};
  prepareScene(g.ctx);
  const scene = g.w.scene.find(s => s.claimId === claim.id)!;
  g.w.npcDist.N03 = 2; g.ctx.rng.next = () => 0.8;
  assert.ok(g.eavesdrop(scene.id).ok);
  const words = `我只敢转述那位修钟匠那句话：『${text}』`;
  assert.equal(scene.lines[0], `白芷：「${words}」`);
  resolveBehaviors(g.ctx);
  const relay = g.w.claims.find(c => c.parentId === claim.id && c.speaker === 'N03')!;
  assert.equal(relay.text, words);
  assert.ok(g.w.memories.some(m => m.holder === 'N05' && m.claimId === relay.id && m.text === words));
  assert.match(retellWords(g.ctx, 'N05', relay), /^白芷传来的说法/);
  const anonymous = makeClaim(g.ctx, {kind:'info', subject:'N04', text, origin:'ANON', speaker:'PLAYER', location:'L3'});
  assert.ok(!retellWords(g.ctx,'N03',anonymous).split('『')[0].includes('修钟匠'));
});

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
