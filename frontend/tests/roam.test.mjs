import test from "node:test";
import assert from "node:assert/strict";
import {
  maps,
  rooms,
  fresh,
  pass,
  path,
  advance,
  readSave,
  portal,
  KEY,
} from "../src/roam/world.ts";
const follow = (s, q) => q.reduce((v, f) => advance(v, f), s);
test("walk the plaza, the riverside and all five buildings in both directions", () => {
  let s = fresh();
  assert.equal(pass(maps.town, s.x, s.y), true);
  for (const id of ["herbs", "inn", "mill", "watch", "hall"]) {
    const d = maps.town.doors.find((v) => v.to === id);
    const r = path(maps.town, s, d);
    assert.ok(r.length, id);
    s = follow(s, r);
    assert.equal(s.place, id);
    assert.deepEqual([s.x, s.y], [d.land.x, d.land.y]);
    const out = maps[id].doors[0];
    assert.equal(portal(maps[id], s), undefined);
    s = follow(s, path(maps[id], s, out));
    assert.equal(s.place, "town");
    assert.deepEqual([s.x, s.y], [d.x, d.y + 1]);
    assert.equal(portal(maps.town, s), undefined);
  }
});
test("interior destinations, walls, obstacles and portals use one foot grid", () => {
  const dots = {
    herbs: [
      [3, 5],
      [16, 6],
    ],
    inn: [
      [6, 8],
      [21, 5],
    ],
    watch: [
      [11, 6],
      [12, 9],
    ],
    hall: [
      [6, 6],
      [14, 13],
    ],
    mill: [
      [6, 6],
      [16, 10],
    ],
  };
  for (const room of rooms) {
    const m = maps[room],
      s = {
        v: 1,
        place: room,
        ...maps.town.doors.find((d) => d.to === room).land,
        face: "up",
      };
    for (const [x, y] of dots[room]) {
      const r = path(m, s, { x, y });
      assert.ok(r.length, `${room}: ${x},${y}`);
      assert.deepEqual(follow(s, r), { ...s, x, y, face: r.at(-1) });
    }
    const p = m.props[0];
    assert.deepEqual(path(m, s, p), []);
    assert.equal(pass(m, p.x, p.y), false);
    assert.equal(pass(m, 0, 0), false);
  }
  assert.equal(pass(maps.town, 1, 20), false);
  assert.equal(pass(maps.watch, 13, 5), false);
  assert.equal(pass(maps.herbs, 14, 7), false);
  assert.equal(pass(maps.town, 44, 16), false);
});
test("cannot cut across tables, nonadjacent cells, closed bars or shores", () => {
  for (const [id, x, y, face] of [
    ["inn", 7, 12, "up"],
    ["mill", 8, 8, "right"],
    ["watch", 12, 4, "right"],
    ["herbs", 13, 8, "up"],
    ["town", 44, 17, "up"],
  ]) {
    const s = { v: 1, place: id, x, y, face };
    assert.ok(pass(maps[id], x, y));
    assert.deepEqual(advance(s, face), s);
  }
  assert.deepEqual(
    path(maps.mill, { x: 8, y: 9 }, { x: 15, y: 9 }).length > 7,
    true,
  );
});
test("isolated versioned save ignores legacy, malformed, blocked and threshold positions", () => {
  const s = fresh();
  assert.notEqual(KEY, "jeekathon.sample.depot.v1");
  assert.deepEqual(readSave(JSON.stringify(s)), s);
  for (const v of [
    "{",
    null,
    "null",
    "{}",
    JSON.stringify({ ...s, place: "toString" }),
    JSON.stringify({ ...s, face: "upward" }),
    JSON.stringify({ ...s, x: -1 }),
    JSON.stringify({ ...s, x: 44, y: 16 }),
    JSON.stringify({ ...s, ...maps.town.doors[0] }),
  ])
    assert.equal(readSave(v), null);
});


test("plaza keeps its meeting platform; both approaches meet the paving cleanly", () => {
  const m = maps.town, tile = (x, y) => m.ground[y * m.w + x];
  for (let x = 48; x <= 50; x++) {
    assert.equal(tile(x, 28), "square");
    assert.equal(tile(x, 29), "road");
    assert.ok(pass(m, x, 28) && pass(m, x, 29));
  }
  for (let y = 18; y < 22; y++)
    for (let x = 52; x < 56; x++) assert.equal(tile(x, y), "deck");
  for (let x = 9; x <= 20; x++) assert.equal(tile(x, 25), "road");
  assert.ok(pass(m, 56, 24), "the eastern roadpost no longer blocks the entrance");
});

test("all four lanes at the west entrance are clear; roadside props still collide on grass", () => {
  const m = maps.town;
  for (let y = 22; y <= 25; y++) {
    for (let x = 18; x < 34; x++) {
      assert.equal(m.ground[y * m.w + x], "road");
      assert.ok(pass(m, x, y), `${x},${y} should be open`);
    }
    assert.deepEqual(path(m, { x: 18, y }, { x: 34, y }), Array(16).fill("right"));
  }
  for (const [kind, x, y] of [["roadpost", 30, 20], ["roadpost", 57, 20], ["planter", 32, 20], ["well", 31, 27]]) {
    const prop = m.props.find((p) => p.kind === kind && p.x === x && p.y === y);
    assert.ok(prop, `${kind} at ${x},${y}`);
    for (let j = y; j < y + prop.h; j++) for (let i = x; i < x + prop.w; i++) {
      assert.equal(m.ground[j * m.w + i], "grass");
      assert.equal(pass(m, i, j), false);
    }
  }
});

test("hall has two mirrored rows and clear cross-aisles and entrance", () => {
  const m = maps.hall, benches = m.props.filter((p) => p.kind === "bench");
  assert.equal(benches.length, 4);
  for (const y of [12, 14]) {
    const [left, right] = benches.filter((p) => p.y === y).sort((a, b) => a.x - b.x);
    assert.equal(left.x + left.w + right.x, 22); // mirror about x=11
    assert.deepEqual([left.w, right.w, left.h, right.h], [4, 4, 1, 1]);
    for (const b of [left, right])
      for (let x = b.x; x < b.x + b.w; x++) assert.equal(pass(m, x, y), false);
  }
  assert.deepEqual(path(m, { x: 2, y: 13 }, { x: 19, y: 13 }), Array(17).fill("right"));
  for (const x of [10, 11])
    assert.deepEqual(path(m, { x, y: 16 }, { x, y: 7 }), Array(9).fill("up"));
});
