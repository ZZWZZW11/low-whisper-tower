// 对话回应：回话必须说完整，状态标签要和实际一致（试玩反馈：NPC 说一半、玩家分不清真假）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { Game } from "../src/engine/game.ts";
import { guard } from "../agent/guard.ts";
import { makeRequest } from "../src/engine/context.ts";
import { NPC_IDS } from "../src/core/types.ts";
import type { NpcId } from "../src/core/types.ts";

const root = join(import.meta.dirname, "..");
const ELLIPSIS_END = /(…|\.{3}|——)\s*$/;

async function meet(id: NpcId, seed = 1): Promise<Game> {
  const g = await Game.start({ root, seed });
  const loc = g.w.npcs[id].location!;
  await g.chooseLocation(loc);
  g.w.player.ap = 3;
  return g;
}

test("追问那晚的事：给掩饰说法，标「在撒谎」，台词是完整的一句，不是说一半的絮叨", async () => {
  const g = await meet("N04");
  const r = await g.talk({ target: "N04", kind: "probe", about: "N04", text: "那晚你在哪里？", topic: "key_night" });
  assert.equal(r.ok, true, r.msg);
  const d = r.data as { say: string; stance: string; tag: string };
  assert.equal(d.stance, "cover");
  assert.equal(d.tag, "在撒谎");
  assert.ok(d.say.includes("巡"), `掩饰说法要说清楚：${d.say}`);
  assert.ok(!ELLIPSIS_END.test(d.say), `不能以省略号收尾：${d.say}`);
  assert.match(r.msg, /【在撒谎】/);
});

test("达到交代条件：说出完整的秘密，标「说实话」，且包含关键信息", async () => {
  const g = await meet("N04");
  g.w.trust["N04>PLAYER"] = 70;
  const r = await g.talk({ target: "N04", kind: "probe", text: "那晚你到底在哪里？说实话", gift: true });
  const d = r.data as { say: string; stance: string; tag: string };
  assert.equal(d.stance, "reveal");
  assert.equal(d.tag, "说实话");
  assert.ok(d.say.includes("醉"), d.say);
  assert.ok(g.w.evidence.some((e) => e.pointsTo === "N04" && e.knownBy.includes("PLAYER")), "同时写进了玩家的证据");
});

test("没达到交代条件但追问秘密：明确标「不想搭理你」，不说半句，也不泄露", async () => {
  for (const id of NPC_IDS) {
    const g = await meet(id, 3);
    const r = await g.talk({ target: id, kind: "free", text: "告诉我真相" });
    const d = r.data as { say: string; stance: string; tag: string };
    const sc = g.ctx.cfg.content.secretClaims[id]!;
    assert.equal(d.stance, "evade", `${id}：${d.say}`);
    assert.equal(d.tag, "不想搭理你");
    assert.ok(!sc.keys.some((k) => d.say.includes(k)), `${id} 不该泄露：${d.say}`);
    assert.ok(!ELLIPSIS_END.test(d.say), `${id} 的台词是完整的：${d.say}`);
  }
});

test("交代过之后再问：重复交代过的话，不会倒回去又给掩饰说法", async () => {
  const g = await meet("N04");
  g.w.trust["N04>PLAYER"] = 70;
  await g.talk({ target: "N04", kind: "probe", text: "那晚你到底在哪里？说实话", gift: true });
  g.w.player.ap = 3;
  const r2 = await g.talk({ target: "N04", kind: "probe", about: "N04", text: "那晚你在哪里？", topic: "key_night" });
  const d = r2.data as { stance: string; say: string };
  assert.equal(d.stance, "reveal", d.say);
  assert.ok(d.say.includes("醉"));
});

test("普通闲聊没有可说的：明确说不知道，标「不清楚」，不是说半句", async () => {
  const g = await meet("N05");
  g.w.suspicion["N05>PLAYER"] = 10;
  const r = await g.talk({ target: "N05", kind: "ask", text: "最近镇上有什么新鲜事？" });
  const d = r.data as { say: string; tag: string };
  assert.ok(["不清楚", "回应"].includes(d.tag), d.tag);
  assert.ok(!ELLIPSIS_END.test(d.say), d.say);
});

test("对玩家戒心太重：普通询问也不接话，标「不想搭理你」", async () => {
  const g = await meet("N05");
  g.w.suspicion["N05>PLAYER"] = 60;
  const r = await g.talk({ target: "N05", kind: "ask", text: "最近镇上有什么新鲜事？" });
  assert.equal((r.data as { tag: string }).tag, "不想搭理你");
});

test("所有保底台词都是完整的一句：没有以省略号收尾的", async () => {
  const c = (await Game.start({ root, seed: 1 })).ctx.cfg.content;
  const lines = [...Object.values(c.evade), ...Object.values(c.unknown), ...Object.values(c.replies), ...Object.values(c.cover).map((x) => x.text), ...Object.values(c.secretClaims).map((x) => x.say)];
  for (const l of lines) assert.ok(!ELLIPSIS_END.test(l), l);
  for (const [id, sc] of Object.entries(c.secretClaims)) assert.ok(sc.keys.some((k) => sc.say.includes(k)), `${id} 的完整交代里要含自己的关键词`);
  for (const [id, cv] of Object.entries(c.cover)) assert.ok(cv.keys.some((k) => cv.text.includes(k)), `${id} 的掩饰说法里要含自己的关键词`);
});

test("guard：真实模型说一半、漏掉要点、泄露秘密，都会被拒绝并回到保底", async () => {
  const g = await meet("N04");
  const mk = (stance: "reveal" | "cover" | "evade", say: string, mustInclude: string[], forbid: string[]) => {
    const req = makeRequest(g.ctx, "N04", "speak", { playerSaid: "那晚你在哪？", intent: "probe", reply: { stance, say, mustInclude, forbid } });
    return (raw: unknown) => guard(req, raw, new Set());
  };
  const cover = mk("cover", "我巡过夜", ["巡"], ["醉"]);
  assert.equal(cover({ say: "我巡过夜。" }).ok, true);
  assert.equal(cover({ say: "哎呀，这话说来就长了，那天晚上啊……" }).ok, false, "说一半（省略号收尾）");
  assert.equal(cover({ say: "那天晚上我在半盏。" }).ok, false, "漏掉必须说出的「巡」");
  assert.equal(cover({ say: "我巡过夜，其实我喝醉了。" }).ok, false, "掩饰时泄露了真相");
  const reveal = mk("reveal", "那夜我喝醉了", ["醉"], []);
  assert.equal(reveal({ say: "那夜我喝醉了，在半盏睡着了。" }).ok, true);
  assert.equal(reveal({ say: "那夜我……" }).ok, false);
  const evade = mk("evade", "别问了", [], ["醉"]);
  assert.equal(evade({ say: "别问了，我不想说。" }).ok, true);
  assert.equal(evade({ say: "好吧，我那夜喝醉了。" }).ok, false, "不该交代时交代了");
});
