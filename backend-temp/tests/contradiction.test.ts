import { test } from "node:test";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { loadConfig } from "../src/core/config.ts";
import { createWorld } from "../src/core/state.ts";
import { Rng } from "../src/core/rng.ts";
import type { Ctx } from "../src/core/ctx.ts";
import { makeClaim, deliverClaim } from "../src/rules/rumor.ts";
import { newEvidence } from "../src/rules/evidence.ts";
import { getSusp } from "../src/core/state.ts";

function mk(): Ctx {
  const cfg = loadConfig(fileURLToPath(new URL("../data", import.meta.url)));
  return { cfg, w: createWorld(cfg, 1), rng: new Rng(1) };
}

test("同一说话人前后说法不同：听者怀疑 +10 并记录矛盾", () => {
  const ctx = mk();
  const a = makeClaim(ctx, { kind: "info", subject: "N04", text: "我巡过夜", origin: "N04", speaker: "N04", location: "L1", topic: "key_night", prop: "patrolled" });
  deliverClaim(ctx, a, "N04", ["N02"], 1);
  const before = getSusp(ctx.w, "N02", "N04");
  const b = makeClaim(ctx, { kind: "info", subject: "N04", text: "我喝醉睡着了", origin: "N04", speaker: "N04", location: "L1", topic: "key_night", prop: "drunk" });
  deliverClaim(ctx, b, "N04", ["N02"], 1);
  assert.equal(getSusp(ctx.w, "N02", "N04") - before, 10);
  assert.equal(ctx.w.contradictions.filter((k) => k.kind === "same_speaker" && k.holder === "N02").length, 1);
});

test("掩饰说法被自己手里的证据推翻：对说话人怀疑 +10", () => {
  const ctx = mk();
  const a = makeClaim(ctx, { kind: "info", subject: "N04", text: "我巡过夜", origin: "N04", speaker: "N04", location: "L1", topic: "key_night", prop: "patrolled" });
  deliverClaim(ctx, a, "N04", ["N02"], 1);
  const before = getSusp(ctx.w, "N02", "N04");
  newEvidence(ctx, { kind: "physical", text: "值班簿空白", pointsTo: "N04", origin: "N02", foundBy: "N02", location: "L4", topic: "key_night", refutes: ["patrolled"] });
  assert.equal(getSusp(ctx.w, "N02", "N04") - before, 10);
  assert.equal(ctx.w.contradictions.some((k) => k.kind === "claim_vs_evidence" && k.holder === "N02"), true);
});

test("两个人说法冲突只记为质询材料，不直接改怀疑", () => {
  const ctx = mk();
  const a = makeClaim(ctx, { kind: "info", subject: "N04", text: "我巡过夜", origin: "N04", speaker: "N04", location: "L1", topic: "key_night", prop: "patrolled" });
  deliverClaim(ctx, a, "N04", ["N02"], 1);
  const before = getSusp(ctx.w, "N02", "N04");
  const b = makeClaim(ctx, { kind: "info", subject: "N04", text: "他那晚在酒馆醉倒", origin: "N05", speaker: "N05", location: "L3", topic: "key_night", prop: "drunk" });
  deliverClaim(ctx, b, "N05", ["N02"], 1);
  assert.equal(getSusp(ctx.w, "N02", "N04"), before);
  assert.equal(ctx.w.contradictions.some((k) => k.kind === "cross_speaker"), true);
});
