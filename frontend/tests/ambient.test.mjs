import test from "node:test";
import assert from "node:assert/strict";
import { maps, rooms } from "../src/roam/world.ts";
import {
  anchors,
  pose,
  footfall,
  flocks,
  updateFlock,
} from "../src/roam/ambientModel.ts";

test("scene anchors are decorative, repeatable, and water never spills into a road tile", () => {
  for (const id of ["town", ...rooms]) {
    const m = maps[id],
      old = JSON.stringify(m),
      a = anchors(m);
    assert.deepEqual(a, anchors(m));
    assert.equal(JSON.stringify(m), old);
    assert.ok(a.length >= 2, id);
    assert.ok(a.filter((x) => x.kind === "butterfly").length <= 2);
    for (const x of a.filter((x) => ["current", "foam"].includes(x.kind))) {
      assert.equal(x.x % 16, 0);
      assert.equal(m.ground[Math.floor(x.y / 16) * m.w + x.x / 16], "river");
    }
    for (const x of a)
      for (const time of [0, 2.3, 22.27, 5391]) {
        assert.equal(pose(x, time, true), 0);
        assert.ok(pose(x, time, false) >= 0 && pose(x, time, false) <= 7);
      }
  }
  assert.equal(anchors(maps.town).filter((a) => a.kind === "foam").length, 1);
});
test("birds flee away from approach, never respawn on a camper and reset on a new visit", () => {
  const group = flocks("town"),
    f = group[0];
  assert.deepEqual(flocks("inn"), []);
  updateFlock(f, 1, { x: f.x + 3, y: f.y });
  assert.equal(f.started, -Infinity);
  updateFlock(f, 2, { x: f.x + 2, y: f.y });
  assert.equal(f.started, 2);
  assert.equal(f.dx, -1);
  updateFlock(f, 20, { x: f.x + 4, y: f.y });
  assert.equal(f.started, 2);
  updateFlock(f, 60, f);
  assert.equal(f.started, 2);
  updateFlock(f, 61, { x: f.x + 3, y: f.y });
  assert.equal(f.started, -Infinity);
  updateFlock(f, 62, { x: f.x - 1, y: f.y });
  assert.equal(f.dx, 1);
  assert.equal(f.started, 62);
  assert.equal(flocks("town")[0].started, -Infinity);
});
test("footfalls depend on committed cell, material and cadence, not input method", () => {
  const walk = (m, x, y, step = 2) =>
    footfall(m, { x: x - 1, y }, { x, y }, "right", step, 1)?.kind;
  assert.deepEqual(
    Array.from({ length: 5 }, (_, i) => walk(maps.town, 27, 23, i + 1)),
    [undefined, "dust", undefined, undefined, "dust"],
  );
  assert.equal(walk(maps.town, 26, 26), "bent");
  assert.equal(walk(maps.town, 40, 20), undefined);
  assert.equal(walk(maps.inn, 12, 9), undefined);
  assert.equal(walk(maps.town, 44, 16), undefined);
  const d = maps.inn.doors[0];
  assert.equal(walk(maps.inn, d.x, d.y), undefined);
  assert.equal(
    footfall(maps.town, { x: 27, y: 23 }, { x: 27, y: 23 }, "up", 2, 1),
    undefined,
  );
});
