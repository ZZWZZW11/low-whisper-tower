import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { FREE_SLOT as KEY, fresh } from "../src/roam/world.ts";

const output = "test-results/ambience",
  base = process.env.BASE_URL || "http://127.0.0.1:4186/";
await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      reducedMotion: "no-preference",
    }),
    errors = [];
  p.on("pageerror", (err) => errors.push(err.message));
  await p.goto(base);
  const img = (sel) => p.locator(sel).evaluate((c) => c.toDataURL());
  const changed = async (sel, expectMove, delay = 850) => {
    const a = await img(sel);
    await p.waitForTimeout(delay);
    assert.equal(
      a !== (await img(sel)),
      expectMove,
      `${sel}: motion ${expectMove}`,
    );
  };
  await p.getByRole("heading", { name: "低语钟楼" }).waitFor();
  await changed(".town-view", true);
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.waitForTimeout(180);
  await changed(".town-view", false);
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.waitForTimeout(700);
  await p.screenshot({ path: `${output}/after-title.png` });
  // Observe the existing game clocks/scene only in the test process. No debug bridge in the shipped game.
  await p.route("**/src/roam/WalkStage.tsx*", async (route) => {
    const r = await route.fetch(),
      original = await r.text(),
      needle = "const ro = new ResizeObserver";
    assert.ok(
      original.includes(needle),
      "instrument the Vite development scene",
    );
    await route.fulfill({
      response: r,
      body: original.replace(
        needle,
        "window.__ambientTestGame = game; " + needle,
      ),
    });
  });
  const at = (place, x, y) =>
    p.waitForFunction(
      ([place, x, y]) => {
        const d = document.querySelector(".walk-surface")?.dataset;
        return d?.place === place && +d.x === x && +d.y === y;
      },
      [place, x, y],
    );
  async function enter(place, x, y) {
    await p.evaluate(
      ([k, s]) => localStorage.setItem(k, JSON.stringify(s)),
      [KEY, { ...fresh(), place, x, y }],
    );
    await p.reload();
    await p.getByRole("button", { name: "自由漫游" }).click();
    await at(place, x, y);
    await p.waitForTimeout(450);
  }
  const observe = () =>
    p.evaluate(() => {
      const scene = window.__ambientTestGame.scene.getScenes(true)[0];
      return scene.children.list
        .filter((o) => o.texture?.key.startsWith("breeze-"))
        .map((o) => o.texture.key);
    });
  for (const [place, x, y] of [
    ["town", 44, 19],
    ["herbs", 8, 10],
    ["inn", 12, 9],
    ["watch", 11, 8],
    ["hall", 11, 6],
    ["mill", 15, 9],
  ]) {
    await enter(place, x, y);
    await changed(".walk-surface canvas", true, 1800);
    await p.waitForTimeout(2300);
    await p.screenshot({
      path: `${output}/after-${place === "town" ? "plaza" : place}.png`,
    });
    const save = () => p.evaluate((k) => localStorage.getItem(k), KEY);
    const slot = await save();
    await p.emulateMedia({ reducedMotion: "reduce" });
    await p.waitForTimeout(210);
    await changed(".walk-surface canvas", false, 380);
    assert.equal(await save(), slot);
    await p.emulateMedia({ reducedMotion: "no-preference" });
  }
  // Observe actual sprites, rather than just asserting a route can reach the patch.
  const active = (key) =>
    p.waitForFunction(
      (k) =>
        window.__ambientTestGame.scene
          .getScenes(true)[0]
          .children.list.some(
            (o) => o.visible && o.texture?.key === `breeze-${k}`,
          ),
      key,
      { timeout: 1600 },
    );
  await enter("town", 36, 14);
  await p.keyboard.press("ArrowRight");
  await at("town", 37, 14);
  await active("flight");
  await active("bent");
  await enter("town", 26, 23);
  await p.keyboard.press("ArrowRight");
  await at("town", 27, 23);
  await p.keyboard.press("ArrowRight");
  await at("town", 28, 23);
  await active("dust");
  // A live round trip must discard the town flock/objects; the return should recreate exactly one set.
  await enter("town", 20, 20);
  const originalCount = (await observe()).length;
  await p.keyboard.press("ArrowUp");
  await at("inn", 13, 16);
  const inside = await observe();
  assert.ok(
    inside.includes("breeze-fire") &&
      !inside.includes("breeze-flag") &&
      !inside.includes("breeze-bird"),
  );
  await p.keyboard.press("ArrowDown");
  await at("town", 20, 20);
  assert.equal((await observe()).length, originalCount);
  await enter("town", 44, 19);
  const metrics = [];
  for (const [width, height] of [
    [1280, 720],
    [1920, 1080],
    [1024, 768],
  ]) {
    await p.setViewportSize({ width, height });
    const values = {};
    for (const mode of ["reduce", "no-preference"]) {
      await p.emulateMedia({ reducedMotion: mode });
      await p.waitForTimeout(550);
      values[mode] = await p.evaluate(
        () =>
          new Promise((resolve) => {
            const e = window.__ambientTestGame.events,
              data = [];
            let start = 0;
            const begin = () => {
                start = performance.now();
              },
              end = () => {
                data.push(performance.now() - start);
                if (data.length === 180) {
                  e.off("prestep", begin);
                  e.off("postrender", end);
                  data.sort((a, b) => a - b);
                  resolve(+data[170].toFixed(2));
                }
              };
            e.on("prestep", begin);
            e.on("postrender", end);
          }),
      );
    }
    metrics.push({
      width,
      height,
      staticP95: values.reduce,
      animatedP95: values["no-preference"],
      delta: +(values["no-preference"] - values.reduce).toFixed(2),
    });
  }
  console.table(metrics);
  await writeFile(
    `${output}/performance.json`,
    JSON.stringify(metrics, null, 2),
  );
  assert.ok(
    metrics.every((v) => v.delta <= 3),
    "p95 frame work delta within 3 ms",
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS: seven live canvases, reduced-motion toggle, save isolation, object cleanup, measured update+render CPU",
  );
} finally {
  await browser.close();
}
