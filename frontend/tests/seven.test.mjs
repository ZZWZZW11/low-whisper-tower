import { test } from "node:test";
import assert from "node:assert/strict";
import { entryPose, stageMarks } from "../src/seven/map.ts";
import { maps, path, dirs, pass } from "../src/roam/world.ts";
import { people, noteText, playerMessage } from "../src/seven/client.ts";

test("七日局：六处门、每处物件与六人同场的站位均可步行接近", () => {
  const locs = ["L1", "L2", "L3", "L4", "L5", "L6"];
  const choices = locs.map((loc) => ({ loc, open: true, name: loc }));
  const here = Object.entries(people).map(([id, name]) => ({ id, name }));
  for (const loc of [null, ...locs]) {
    const view = {
      phase: loc ? "act" : "choose_location",
      here,
      choices,
      player: { location: loc },
    };
    const start = entryPose(view),
      m = maps[start.place],
      marks = stageMarks(view);
    assert.ok(marks.length >= 6);
    for (const a of marks) {
      const canReach = [
        a,
        ...Object.values(dirs).map((d) => ({ x: a.x + d.x, y: a.y + d.y })),
      ].some(
        (p) =>
          pass(m, p.x, p.y) &&
          ((p.x === start.x && p.y === start.y) || path(m, start, p).length),
      );
      assert.ok(canReach, `${loc} / ${a.id}`);
    }
  }
});
test("镇民的私下权重不随对白、盟友线索或集会日志显示", () => {
  assert.equal(
    playerMessage("talk", {
      ok: true,
      data: { say: "听到了。", notes: ["怀疑 +10"] },
    }),
    "听到了。",
  );
  assert.equal(noteText("他最怀疑的是你（73）"), "他最怀疑的是你");
  assert.ok(!playerMessage("end", { log: ["私有"] }).includes("私有"));
});
