import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/config.ts";
import { createWorld } from "../src/core/state.ts";
import { Rng } from "../src/core/rng.ts";
import type { Ctx } from "../src/core/ctx.ts";
import { computeNpcVotes, finalizeVote } from "../src/rules/vote.ts";
import { pairKey } from "../src/core/types.ts";

function mk(): Ctx {
  const cfg = loadConfig(join(import.meta.dirname, "..", "data"));
  return { cfg, w: createWorld(cfg, 1), rng: new Rng(1) };
}
import { join } from "node:path";

/** 19.1 的状态：对戚守怀疑 贺70 白47 柳40 朔30 沈32；信任取初始值。 */
function setup19_1(ctx: Ctx, liu = 40) {
  const s = ctx.w.suspicion;
  s[pairKey("N02", "N04")] = 70; s[pairKey("N03", "N04")] = 47; s[pairKey("N05", "N04")] = liu;
  s[pairKey("N06", "N04")] = 30; s[pairKey("N01", "N04")] = 32;
}
const ATT = ["N01", "N02", "N03", "N04", "N05", "N06"] as const;

test("19.1 投票：贺白柳赞成，阿朔反对，沈赞成，玩家赞成 → 73% 定罪", () => {
  const ctx = mk(); setup19_1(ctx);
  const pv = computeNpcVotes(ctx, "N04", "N02", ATT, []);
  assert.deepEqual(pv.votes, { N02: "赞成", N03: "赞成", N05: "赞成", N06: "反对", N01: "赞成", N04: "反对" });
  assert.equal(pv.scores["N03"], 52); assert.equal(pv.scores["N05"], 50);
  assert.equal(pv.scores["N06"], 35); assert.equal(pv.scores["N01"], 52);
  const v = finalizeVote(ctx, pv, "赞成");
  assert.equal(v.yes, 5.5); assert.equal(v.total, 7.5); assert.equal(v.kind, "处死");
});

test("19.1：玩家投反对仍刚好 60% 定罪；弃权 4.5/6.5 也定罪", () => {
  const ctx = mk(); setup19_1(ctx);
  const pv = computeNpcVotes(ctx, "N04", "N02", ATT, []);
  const no = finalizeVote(ctx, pv, "反对");
  assert.equal(no.yes, 4.5); assert.equal(no.total, 7.5); assert.equal(no.kind, "处死");
  const ab = finalizeVote(ctx, pv, "弃权");
  assert.equal(ab.total, 6.5); assert.equal(ab.kind, "处死");
});

test("19.1：没给柳三娘看抄页（柳怀疑 30）她投反对，NPC 赞成 3.5，玩家赞成才刚好 60%", () => {
  const ctx = mk(); setup19_1(ctx, 30);
  ctx.w.suspicion[pairKey("N01", "N04")] = 32;
  const pv = computeNpcVotes(ctx, "N04", "N02", ATT, []);
  assert.equal(pv.votes["N05"], "反对");
  assert.equal(finalizeVote(ctx, pv, "赞成").kind, "处死");
  assert.equal(finalizeVote(ctx, pv, "弃权").kind, "无罪");
  assert.equal(finalizeVote(ctx, pv, "反对").kind, "无罪");
});

test("被指认者是玩家：固定投反对并计入分母", () => {
  const ctx = mk();
  const s = ctx.w.suspicion;
  for (const id of ["N01", "N02", "N03", "N05", "N06"] as const) s[pairKey(id, "PLAYER")] = 80;
  const pv = computeNpcVotes(ctx, "PLAYER", "N02", ["N01", "N02", "N03", "N05", "N06"], []);
  const v = finalizeVote(ctx, pv, "赞成");
  assert.equal(v.votes["PLAYER"], "反对");
  assert.equal(v.total, 5.5 + 1 + 0 - 0 + 0 - 0 + 0);
});
