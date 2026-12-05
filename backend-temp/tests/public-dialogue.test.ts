import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { Game } from "../src/engine/game.ts";
import { NPC_IDS } from "../src/core/types.ts";
import type { NpcId } from "../src/core/types.ts";

const root = join(import.meta.dirname, "..");
async function meet(id: NpcId) {
  const g = await Game.start({ root, seed: 1 });
  await g.chooseLocation(g.w.npcs[id].location!);
  g.w.player.ap = 3;
  return g;
}

test("六人身份与工作可在无模型时回答", async () => {
  for (const id of NPC_IDS) for (const kind of ["free", "ask"] as const) for (const question of ["你是谁？", "你在镇上做什么？"]) {
    const g = await meet(id);
    const r = await g.talk({ target: id, kind, text: question });
    const d = r.data as { say: string; tag: string; source: string };
    assert.equal(d.source, "fallback");
    assert.ok(d.say.includes(g.ctx.cfg.npcById[id]!.title), d.say);
    assert.equal(d.tag, "回应");
  }
});

test("公开背景可回答，不知道的具体问题仍说不知道", async () => {
  const g = await meet("N03");
  const a = await g.talk({ target: "N03", kind: "free", text: "小镇发生了什么？" });
  assert.match((a.data as { say: string }).say, /钟楼/);
  const b = await g.talk({ target: "N03", kind: "free", text: "山那边有多少只鸟？" });
  assert.equal((b.data as { tag: string }).tag, "不清楚");
});

test("真实模式发送公开上下文，成功输出被采纳，失败及敏感输出安全回退", async () => {
  const oldFetch = globalThis.fetch;
  try {
    for (const id of NPC_IDS) {
      const g = await meet(id);
      g.rt.mode = "real";
      g.rt.cfg = { provider: "test", baseUrl: "https://example.invalid", model: "test", apiKeyEnv: "", apiKey: "test", timeoutMs: 300, maxRetries: 0, temperature: 0 };
      globalThis.fetch = async (_url, init) => {
        const payload = JSON.parse(String(init?.body));
        const request = JSON.parse(payload.messages[1].content);
        assert.equal(request.ctx.npc.goal, "");
        assert.equal(request.ctx.npc.weakness, "");
        assert.ok(request.ctx.memories.every((m: { text: string }) => g.ctx.cfg.content.background.includes(m.text)));
        assert.deepEqual(request.ctx.evidence, []);
        assert.equal(request.reply.forbid, undefined);
        return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ say: `我是${g.ctx.cfg.npcById[id]!.title}。` }) } }] }), { status: 200 });
      };
      const r = await g.talk({ target: id, kind: "free", text: "你是谁？" });
      assert.equal((r.data as { source: string }).source, "model");
      assert.match((r.data as { say: string }).say, new RegExp(g.ctx.cfg.npcById[id]!.title));
    }
    for (const mode of ["failure", "invalid", "secret"]) {
      const g = await meet("N04");
      g.rt.mode = "real";
      g.rt.cfg = { provider: "test", baseUrl: "https://example.invalid", model: "test", apiKeyEnv: "", apiKey: "test", timeoutMs: 300, maxRetries: 0, temperature: 0 };
      globalThis.fetch = async () => {
        if (mode === "failure") throw new Error("timeout");
        const text = mode === "invalid" ? "not json" : JSON.stringify({ say: "我是守夜人，那晚我喝醉了。" });
        return new Response(JSON.stringify({ choices: [{ message: { content: text } }] }), { status: 200 });
      };
      const r = await g.talk({ target: "N04", kind: "free", text: "你是谁？" });
      const d = r.data as { source: string; say: string };
      assert.equal(d.source, "fallback");
      assert.match(d.say, /守夜人/);
      assert.doesNotMatch(d.say, /醉/);
    }
  } finally { globalThis.fetch = oldFetch; }
});
