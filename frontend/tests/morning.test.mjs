import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import WebSocket from "ws";
import { newGame, perform, move, view } from "../server/rules.ts";
import { createService } from "../server/service.ts";
import { maps, path, fresh } from "../src/roam/world.ts";
const provider = async () => {
  throw Error("首晨不应请求云服务");
};
const act = (s, action) => perform(s, action, provider);
const pick = { kind: "chooseSquare" };
const choice = (id) => ({ kind: "morning", choice: id });

test('午后两路：走到现场获取有来源的材料，第二日结束在会前', async () => {
  for (const witness of [false, true]) {
    const s = newGame('first-morning');
    const end = () => act(s, { kind: 'end' });
    const visit = place => act(s, { kind: 'visit', place });
    async function investigate(id) {
      const { leads, actors } = view(s).morning;
      const anchor = actors.find(a => a.id === leads.find(l => l.id === id).target);
      const map = maps[s.pose.place];
      for (let y = anchor.y - 2; y <= anchor.y + 2; y++) {
        for (let x = anchor.x - 2; x <= anchor.x + 2; x++) {
          if (Math.abs(x-anchor.x)+Math.abs(y-anchor.y)>2) continue;
          const steps = path(map, s.pose, { x, y });
          if (!steps.length && (s.pose.x !== x || s.pose.y !== y)) continue;
          move(s, {start:s.pose, steps});
          await act(s, { kind:'lead', id });
          const ap = s.ap, count = s.notes.length;
          await act(s, { kind:'lead', id });
          assert.equal(s.ap, ap);
          assert.equal(s.notes.length, count);
          return;
        }
      }
      assert.fail(`目标不可达: ${id}`);
    }
    await act(s, pick);
    await end();
    await visit(witness ? 'inn' : 'watch');
    await assert.rejects(visit('inn'));
    await assert.rejects(act(s, { kind:'lead', id:'admit' }));
    await investigate(witness ? 'witness' : 'page');
    if (!witness) await investigate('file-page');
    await end();
    await visit('inn');
    if (!witness) await investigate('flask');
    await end();
    await visit('watch');
    await investigate(witness ? 'admit' : 'file-flask');
    await end();
    await visit('herbs');
    await investigate('seal');
    await end();
    assert.equal(s.turn, 5);
    assert.equal(view(s).morning.phase, 'assembly-door');
    assert.equal(s.notes.some(n => n.id === 'lead:witness'), witness);
    assert.equal(s.notes.some(n => n.id === 'lead:file-flask'), !witness);
    await assert.rejects(end());
  }
});

test("首晨只投影已经获准的场景；不在场不能读，旁观不是偷听，重听不扣点", async () => {
  const s = newGame("first-morning");
  assert.deepEqual(view(s).morning.actors, []);
  await assert.rejects(act(s, choice("listen")), /确认/);
  await act(s, pick);
  assert.deepEqual(
    view(s).morning.actors.map((a) => a.id),
    ["notice", "bai", "qi"],
  );
  await assert.rejects(act(s, choice("notice")), /走近/);
  await assert.rejects(act(s, { kind: "search" }), /首晨/);
  await act(s, choice("watch"));
  assert.deepEqual(
    view(s).notes.map((n) => n.kind),
    ["seen"],
  );
  assert.equal(s.ap, 3);
  await act(s, choice("listen"));
  await act(s, choice("listen"));
  await act(s, choice("join"));
  assert.equal(s.ap, 1);
  assert.deepEqual(
    s.notes.slice(1).map((n) => n.kind),
    ["said", "said", "said", "said"],
  );
  assert.match(s.notes[1].who, /白芷/);
  assert.match(s.notes[2].who, /戚守/);
  move(s, { start: s.pose, steps: path(maps.town, s.pose, { x: 36, y: 19 }) });
  await act(s, choice("notice"));
  assert.equal(s.ap, 0);
  const previous = s.pose;
  assert.throws(
    () =>
      move(s, {
        start: s.pose,
        steps: path(maps.town, s.pose, { x: 33, y: 19 }),
      }),
    /广场/,
  );
  assert.deepEqual(s.pose, previous);
  await act(s, { kind: "end" });
  assert.equal(s.turn, 1);
  assert.equal(s.ap, 3);
  assert.deepEqual(view(s).morning.actors, []);
  await assert.rejects(act(s, { kind: "end" }), /午钟/);
  assert.throws(() => move(s, { start: s.pose, steps: ["right"] }), /走动/);
  const skipped = newGame("first-morning");
  await act(skipped, pick);
  await act(skipped, { kind: "end" });
  assert.deepEqual(skipped.notes, []);
});

test("同一访客两份独立调查：重开、续玩、版本、动作去重及 WS 回执", async () => {
  const svc = createService(":memory:", provider);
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
  const base = `http://127.0.0.1:${server.address().port}`;
  let ws,
    cookies = "";
  const request = (route, body, cookie = cookies) =>
    fetch(base + route, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const ok = async (route, body, cookie) => {
    const r = await request(route, body, cookie);
    assert.equal(r.status, 200);
    return r.json();
  };
  try {
    const echo = await request("/api/echo/session", {});
    const ec = echo.headers.get("set-cookie").split(";")[0];
    cookies = ec;
    await ok("/api/echo/action", {
      id: randomUUID(),
      revision: 0,
      action: { kind: "end" },
    });
    const m = await request("/api/morning/session", {
      prior: { ...fresh(), place: "inn", x: 7, y: 8 },
    });
    const mc = m.headers.get("set-cookie").split(";")[0];
    assert.deepEqual((await m.json()).pose, fresh());
    cookies = ec + "; " + mc;
    assert.equal(
      (
        await request(
          "/api/morning/state",
          undefined,
          mc.replace(mc.split("=")[1], ec.split("=")[1]),
        )
      ).status,
      401,
    );
    ws = new WebSocket(base.replace("http:", "ws:") + "/api/morning/events", {
      headers: { Cookie: cookies },
    });
    assert.equal(
      JSON.parse((await once(ws, "message"))[0]).view.ruleVersion,
      "morning.1",
    );
    const push = once(ws, "message");
    const cmd = { id: randomUUID(), revision: 0, action: pick };
    await ok("/api/morning/action", cmd);
    assert.equal(JSON.parse((await push)[0]).view.morning.phase, "square");
    const listen = { id: randomUUID(), revision: 1, action: choice("listen") };
    await ok("/api/morning/action", listen);
    assert.equal((await ok("/api/morning/action", listen)).view.ap, 2);
    assert.equal(
      (await request("/api/morning/action", { ...listen, id: randomUUID() }))
        .status,
      409,
    );
    const noon = await ok("/api/morning/action", {
      id: randomUUID(),
      revision: 2,
      action: { kind: "end" },
    });
    assert.deepEqual((await ok("/api/morning/session", {})).view, noon.view);
    const echoReset = await request("/api/echo/session", { reset: true });
    assert.equal((await echoReset.json()).view.turn, 0);
    cookies = echoReset.headers.get("set-cookie").split(";")[0] + "; " + mc;
    assert.deepEqual((await ok("/api/morning/state")).view, noon.view);
    await ok("/api/echo/action", {
      id: randomUUID(),
      revision: 0,
      action: { kind: "end" },
    });
    const reset = await ok("/api/morning/session", { reset: true });
    assert.equal(reset.view.morning.phase, "choose");
    assert.deepEqual(reset.view.notes, []);
    assert.equal((await ok("/api/echo/state")).view.turn, 1);
  } finally {
    ws?.terminate();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  }
});
