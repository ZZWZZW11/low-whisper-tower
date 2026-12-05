import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";
import { maps, path, fresh } from "../src/roam/world.ts";
import { changedSpans } from "../src/echo/diff.ts";
import { newGame, perform, view, move } from "../server/rules.ts";
import { Sessions } from "../server/sessions.ts";
import { cloudProvider, parseAnswer, messages } from "../server/provider.ts";
import { createService } from "../server/service.ts";
const timedOff = async () => {
  throw Error("unavailable");
};
const line = "  值班簿上有一段没写。\n我不知道那时谁在岗。  ";
const talk = (text, npc = "liu", backup = false) => ({
  kind: "talk",
  text,
  npc,
  backup,
});
const by = (s, place, x, y) => {
  s.pose = { ...fresh(), place, x, y };
};
const live = async (c) => ({
  reply: "客人，你看的是哪一栏？",
  topic: c.text.includes("没写") ? "gap" : "idle",
  quote: c.text.includes("没写") ? "值班簿上有一段没写" : "",
});
const act = (s, a, m = live) => perform(s, a, m);
const walkTo = (store, id, to) => {
  const p = store.snapshot(id).pose,
    steps = path(maps[p.place], p, to);
  assert.ok(
    steps.length || (p.x === to.x && p.y === to.y),
    `unreachable ${p.place} ${p.x},${p.y} → ${to.x},${to.y}`,
  );
  return store.walk(id, { start: p, steps });
};
const enter = (store, id, place) => {
  const p = store.snapshot(id).pose;
  const door = maps[p.place].doors.find((d) => d.to === place);
  assert.ok(door);
  return walkTo(store, id, door);
};

test("all five doors stay traversable, and an action cannot use a distant scene", async () => {
  const s = newGame();
  await assert.rejects(act(s, { kind: "search" }), /走近/);
  for (const door of maps.town.doors) {
    const steps = path(maps.town, s.pose, door);
    move(s, { start: s.pose, steps });
    assert.equal(s.pose.place, door.to);
    move(s, {
      start: s.pose,
      steps: path(maps[door.to], s.pose, maps[door.to].doors[0]),
    });
    assert.equal(s.pose.place, "town");
  }
  assert.equal(s.ap, 3);
});
test("announcement freely readable; clue only charged once; watched desk closed", async () => {
  const s = newGame();
  by(s, "town", 36, 19);
  await act(s, { kind: "notice" });
  await act(s, { kind: "inspect" });
  await act(s, { kind: "inspect" });
  assert.equal(s.ap, 2);
  assert.equal(s.notes[0].kind, "said");
  by(s, "watch", 8, 9);
  await assert.rejects(act(s, { kind: "search" }), /桌旁/);
  await act(s, { kind: "end" });
  await act(s, { kind: "search" });
  await act(s, { kind: "search" });
  assert.equal(s.ap, 1);
  assert.match(s.notes.at(-1).text, /02:10–03:40/);
});
test("fully free small talk, repeated follow-up and no false propagation", async () => {
  const s = newGame();
  by(s, "inn", 8, 8);
  let calls = [];
  const m = async (c) => {
    calls.push(structuredClone(c));
    return live(c);
  };
  await act(s, talk("今天卖什么酒？"), m);
  await act(s, talk("  再来半盏。  "), m);
  assert.equal(calls[1].text, "  再来半盏。  ");
  assert.equal(calls[1].history.length, 1);
  assert.equal(s.ap, 2);
  for (let i = 0; i < 3; i++) await act(s, { kind: "end" });
  by(s, "herbs", 14, 9);
  assert.equal(view(s).canHear, false);
  assert.equal(s.pair, null);
});
test("unavailable/invalid provider is labelled, free and retryable; offline delivery is explicit", async () => {
  const s = newGame();
  by(s, "inn", 8, 8);
  for (const m of [
    timedOff,
    async () => ({ reply: "你好", topic: "gap", quote: "捏造的原话" }),
  ]) {
    const r = await act(s, talk(line), m);
    assert.equal(r.mode, "fallback");
    assert.equal(r.committed, false);
    assert.equal(s.history.liu.length, 0);
    assert.equal(s.pair, null);
    assert.equal(s.ap, 3);
  }
  const r = await act(s, talk(line, "liu", true), timedOff);
  assert.equal(r.mode, "fallback");
  assert.equal(r.committed, true);
  assert.equal(s.pair.original.text, line);
  assert.equal(s.ap, 2);
});
test("one source, no unseen conversations, delivery at dusk, audible in person in the shop", async () => {
  const s = newGame();
  by(s, "inn", 8, 8);
  await act(s, talk(line));
  assert.equal(s.pair.original.text, line);
  assert.equal(s.carrier.delivered, undefined);
  await act(s, { kind: "end" });
  assert.equal(s.carrier.delivered, undefined);
  await act(s, { kind: "end" });
  assert.ok(s.carrier.delivered);
  assert.ok(!JSON.stringify(view(s)).includes(s.carrier.delivered));
  by(s, "herbs", 14, 9);
  assert.equal(view(s).canHear, false);
  await act(s, { kind: "end" });
  assert.equal(view(s).canHear, true);
  assert.equal(s.pair.heard, undefined);
  const r = await act(s, { kind: "hear" });
  assert.equal(s.pair.heard.text, r.text);
  assert.equal(s.pair.heard.turn, 3);
  assert.equal(s.notes.length, 2);
  await assert.rejects(act(s, { kind: "hear" }));
});
test("an utterance after the dusk meeting waits until the next real meeting", async () => {
  const s = newGame();
  s.turn = 2;
  by(s, "inn", 8, 8);
  await act(s, talk(line));
  for (let i = 0; i < 2; i++) {
    await act(s, { kind: "end" });
    assert.equal(s.carrier.delivered, undefined);
  }
  await act(s, { kind: "end" });
  assert.ok(s.carrier.delivered);
});
test("model context belongs to interlocutor; exact quote and input constraints", async () => {
  const s = newGame();
  by(s, "inn", 8, 8);
  await act(s, talk("只有酒馆能听到这个暗号"));
  by(s, "herbs", 14, 9);
  let got;
  await act(s, talk("你好", "bai"), async (c) => {
    got = structuredClone(c);
    return live(c);
  });
  assert.equal(got.history.length, 0);
  assert.equal(got.heard, null);
  assert.ok(!JSON.stringify(messages(got)).includes("暗号"));
  assert.throws(() =>
    parseAnswer({ reply: " ", topic: "idle", quote: "" }, "你好"),
  );
  await assert.rejects(act(s, talk("   ", "bai")));
});
test("desktop route with world footstep validation, SQLite idempotency and durable resume", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lwt-echo-"));
  const file = join(dir, "test.db");
  let db = new Sessions(file);
  try {
    const id = db.create(),
      other = db.create();
    let seq = 0;
    const cmd = (action) => ({
      id: "action-id-" + ++seq,
      revision: db.snapshot(id).view.revision,
      action,
    });
    const doIt = (a) => db.act(id, cmd(a), live);
    walkTo(db, id, { x: 36, y: 19 });
    await doIt({ kind: "inspect" });
    await doIt({ kind: "end" });
    enter(db, id, "watch");
    walkTo(db, id, { x: 8, y: 9 });
    await doIt({ kind: "search" });
    enter(db, id, "town");
    enter(db, id, "inn");
    walkTo(db, id, { x: 8, y: 8 });
    const c = cmd(talk(line));
    let calls = 0;
    const m = async (input) => {
      calls++;
      return live(input);
    };
    const got = await db.act(id, c, m);
    assert.equal(got.view.ap, 0);
    await db.act(id, c, m);
    assert.equal(calls, 1);
    await assert.rejects(db.act(id, { ...c, action: talk("改过") }, m));
    await doIt({ kind: "end" });
    await doIt({ kind: "end" });
    enter(db, id, "town");
    enter(db, id, "herbs");
    walkTo(db, id, { x: 14, y: 9 });
    await doIt({ kind: "hear" });
    let before = db.snapshot(id);
    assert.equal(before.view.pair.original.text, line);
    assert.ok(before.view.pair.heard);
    assert.equal(db.snapshot(other).view.pair, null);
    db.close();
    db = new Sessions(file);
    assert.deepEqual(db.snapshot(id), before);
    db.forget(id);
    assert.equal(db.exists(id), false);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test("only changed Chinese characters are marked, and both original texts are reconstructible", () => {
  const a = "簿上空了一栏。",
    b = "簿上少了一栏。";
  const [x, y] = changedSpans(a, b);
  assert.equal(x.map((i) => i.text).join(""), a);
  assert.equal(y.map((i) => i.text).join(""), b);
  assert.deepEqual(
    x.filter((i) => i.changed).map((i) => i.text),
    ["空"],
  );
  assert.deepEqual(
    y.filter((i) => i.changed).map((i) => i.text),
    ["少"],
  );
});
test("compatible adapter makes the expected HTTP request (local provider double only)", async () => {
  let recv;
  const endpoint = createServer(async (req, res) => {
    let text = "";
    for await (const b of req) text += b;
    recv = {
      url: req.url,
      auth: req.headers.authorization,
      body: JSON.parse(text),
    };
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: '{"reply":"半盏也卖。","topic":"idle","quote":""}',
            },
          },
        ],
      }),
    );
  });
  endpoint.listen(0, "127.0.0.1");
  await once(endpoint, "listening");
  try {
    const provider = cloudProvider({
      LWT_LLM_BASE_URL: `http://127.0.0.1:${endpoint.address().port}/v1`,
      LWT_LLM_API_KEY: "test-only",
      LWT_LLM_MODEL: "stand-in",
    });
    const c = { npc: "liu", text: "今天卖什么酒？", history: [], heard: null };
    assert.equal((await provider(c)).reply, "半盏也卖。");
    assert.equal(recv.url, "/v1/chat/completions");
    assert.equal(recv.body.model, "stand-in");
    assert.equal(recv.auth, "Bearer test-only");
    assert.match(recv.body.messages.at(-1).content, /今天卖什么酒/);
  } finally {
    endpoint.closeAllConnections();
    await new Promise((r) => endpoint.close(r));
  }
});
test("HTTP cookie, same-origin checks and player-only WebSocket reconnect snapshots", async () => {
  const svc = createService(":memory:", timedOff);
  const server = createServer(
    (req, res) =>
      void svc.handle(req, res, () => {
        res.writeHead(404);
        res.end();
      }),
  );
  svc.bind(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  let ws;
  try {
    const u = `http://127.0.0.1:${server.address().port}`,
      headers = { "Content-Type": "application/json" };
    let r = await fetch(u + "/api/echo/state");
    assert.equal(r.status, 401);
    r = await fetch(u + "/api/echo/session", {
      method: "POST",
      headers,
      body: JSON.stringify({ prior: { ...fresh(), place: "inn", x: 8, y: 8 } }),
    });
    const cookie = r.headers.get("set-cookie");
    assert.match(cookie, /HttpOnly/);
    headers.Cookie = cookie.split(";")[0];
    const first = await r.json();
    assert.equal(first.view.turn, 0);
    assert.equal(first.pose.place, "inn");
    r = await fetch(u + "/api/echo/action", {
      method: "POST",
      headers: { ...headers, Origin: "https://invalid.example" },
      body: "{}",
    });
    assert.equal(r.status, 403);
    const url = u.replace("http:", "ws:") + "/api/echo/events";
    ws = new WebSocket(url, { headers });
    const init = JSON.parse((await once(ws, "message"))[0]);
    assert.equal(init.view.turn, 0);
    const pushed = once(ws, "message");
    r = await fetch(u + "/api/echo/action", {
      method: "POST",
      headers,
      body: JSON.stringify({
        id: "local-id-test",
        revision: 0,
        action: { kind: "end" },
      }),
    });
    assert.equal(r.status, 200);
    const evt = JSON.parse((await pushed)[0]);
    assert.equal(evt.view.turn, 1);
    assert.ok(!("carrier" in evt.view));
    ws.terminate();
    ws = new WebSocket(url, { headers });
    assert.equal(JSON.parse((await once(ws, "message"))[0]).view.turn, 1);
  } finally {
    ws?.terminate();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});

test("private guesses are free and cannot seed even a correctly worded rumor", async () => {
  const s = newGame();
  await act(s, { kind: "guess", text: line });
  assert.equal(s.ap, 3);
  assert.equal(s.notes[0].kind, "guess");
  assert.equal(s.notes[0].text, line);
  await act(s, { kind: "end" });
  await act(s, { kind: "end" });
  assert.equal(s.carrier, null);
  assert.equal(s.pair, null);
});
test("out-of-scope provider classification is never a ledger claim", async () => {
  const s = newGame();
  by(s, "inn", 8, 8);
  await act(s, talk("黄酒几文？"), async () => ({
    reply: "半盏也卖。",
    topic: "gap",
    quote: "黄酒几文",
  }));
  assert.equal(s.pair, null);
});
