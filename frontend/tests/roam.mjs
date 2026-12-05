import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { KEY, fresh, maps, dirs, path, TILE } from "../src/roam/world.ts";
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      reducedMotion: "reduce",
    }),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const base = process.env.BASE_URL || "http://127.0.0.1:4186/";
  await mkdir("test-results", { recursive: true });
  const legacyKey = "jeekathon.sample.depot.v1",
    legacyValue = "legacy-progress-must-survive";
  await p.addInitScript(
    ([k, v]) => localStorage.setItem(k, v),
    [legacyKey, legacyValue],
  );
  const view = p.locator(".walk-surface"),
    save = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY),
    press = (n) => p.getByRole("button", { name: n, exact: true }).click();
  const at = async (place, x, y) =>
    p.waitForFunction(
      ([a, b, c]) => {
        const d = document.querySelector(".walk-surface")?.dataset;
        return d?.place === a && +d.x === b && +d.y === c;
      },
      [place, x, y],
      { timeout: 8500 },
    );
  const shot = async (name) =>
    p.screenshot({ path: `test-results/roam-${name}.png` });
  const sizes = [
    [1280, 720],
    [1920, 1080],
    [1024, 768],
  ];
  const cameras = async (name) => {
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height });
      await p.waitForTimeout(110);
      const d = await view.evaluate((e) => ({ ...e.dataset }));
      const m = maps[d.place];
      assert.ok(
        +d.cameraX >= 0 &&
          +d.cameraX + +d.viewW <= m.w * TILE &&
          +d.cameraY >= 0 &&
          +d.cameraY + +d.viewH <= m.h * TILE,
        `${name}: camera bounds`,
      );
      const b = await view.locator("canvas").boundingBox();
      assert.ok(
        b && Math.abs(b.width - width) < 2 && Math.abs(b.height - height) < 2,
      );
      await shot(`${name}-${width}`);
    }
    await p.setViewportSize({ width: 1280, height: 720 });
    await p.waitForTimeout(125);
  };
  const pick = async (x) => {
    const q = await view.evaluate((e, q) => {
      const d = e.dataset,
        b = e.getBoundingClientRect();
      return {
        x:
          b.x +
          (((q.x + 0.5) * 16 - Number(d.cameraX)) * b.width) / Number(d.viewW),
        y:
          b.y +
          (((q.y + 0.5) * 16 - Number(d.cameraY)) * b.height) / Number(d.viewH),
      };
    }, x);
    return q;
  };
  async function go(target, expect) {
    let s = await save();
    for (let i = 0; i < 32; i++) {
      const a = path(maps[s.place], s, target);
      if (!a.length) {
        assert.ok(s.x === target.x && s.y === target.y);
        return;
      }
      let cur = { x: s.x, y: s.y },
        last = null;
      for (const f of a) {
        cur = { x: cur.x + dirs[f].x, y: cur.y + dirs[f].y };
        const q = await pick(cur);
        const size = p.viewportSize();
        if (
          q.x < 18 ||
          q.y < 18 ||
          q.x > size.width - 18 ||
          q.y > size.height - 18
        )
          break;
        last = { ...cur };
      }
      assert.ok(last, "next path cell visible");
      const q = await pick(last);
      await p.mouse.click(q.x, q.y);
      const end = last.x === target.x && last.y === target.y;
      if (end && expect) await at(expect.place, expect.x, expect.y);
      else await at(s.place, last.x, last.y);
      if (end) return;
      s = await save();
    }
    throw Error("path exceeded step budget");
  }
  await p.goto(base);
  await p.getByRole("heading", { name: "低语钟楼" }).waitFor();
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await shot(`title-${width}`);
  }
  await p.setViewportSize({ width: 1280, height: 720 });
  await press("操作说明");
  await p.getByRole("dialog").waitFor();
  await p.keyboard.press("Escape");
  assert.equal(await save(), null);
  await press("进入寂钟镇");
  const spawn = fresh();
  await at("town", spawn.x, spawn.y);
  await p.waitForTimeout(4400);
  await cameras("plaza");
  await p.keyboard.press("KeyD");
  await at("town", spawn.x + 1, spawn.y);
  await p.keyboard.press("ArrowLeft");
  await at("town", spawn.x, spawn.y);
  // Cross the former roadpost cell with the keyboard, then click a straight route back.
  await go({ x: 26, y: 23 });
  for (let x = 27; x <= 34; x++) {
    await p.keyboard.press("ArrowRight");
    await at("town", x, 23);
  }
  const west = await pick({ x: 26, y: 23 });
  await p.mouse.click(west.x, west.y);
  for (let x = 33; x >= 26; x--) await at("town", x, 23);
  await shot("west-entry");
  for (const id of ["herbs", "inn", "mill", "watch", "hall"]) {
    const door = maps.town.doors.find((d) => d.to === id),
      ret = maps[id].doors[0];
    await go(ret.land);
    await p.keyboard.down("ArrowUp");
    await at(id, door.land.x, door.land.y);
    await p.waitForTimeout(340);
    const landed = await save();
    assert.deepEqual([landed.x, landed.y], [door.land.x, door.land.y]);
    await p.keyboard.up("ArrowUp");
    const goal = {
      herbs: { x: 8, y: 10 },
      inn: { x: 12, y: 9 },
      mill: { x: 15, y: 9 },
      watch: { x: 11, y: 8 },
      hall: { x: 11, y: 6 },
    }[id];
    await go(goal);
    await cameras(id);
    if (id === "hall") {
      await go({ x: 11, y: 13 });
      await go({ x: 3, y: 13 });
      await go({ x: 19, y: 13 });
    }
    if (id === "mill") {
      await go({ x: 8, y: 9 });
      await p.keyboard.down("KeyD");
      await p.waitForTimeout(300);
      await p.keyboard.up("KeyD");
      await at(id, 8, 9);
      const stone = await pick({ x: 11, y: 9 });
      await p.mouse.click(stone.x, stone.y);
      await p.waitForTimeout(270);
      await at(id, 8, 9);
      const old = await save();
      await p.reload();
      await press("继续漫游");
      await at(id, old.x, old.y);
      assert.deepEqual(await save(), old);
      await go({ x: 15, y: 9 });
    }
    await go(ret, { place: "town", ...ret.land });
    console.log("verified:", id);
  }
  await p.keyboard.press("Escape");
  await press("重新开始");
  await press("取消");
  assert.notDeepEqual(await save(), spawn);
  await press("重新开始");
  await p.getByRole("dialog").getByRole("button", { name: "重新开始" }).click();
  await at("town", spawn.x, spawn.y);
  assert.equal(
    await p.evaluate((k) => localStorage.getItem(k), legacyKey),
    legacyValue,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS: title, five round trips, three resolutions, both controls, collision and pathfinding, reload, reset, save isolation",
  );
} finally {
  await browser.close();
}
