import { test } from "node:test";
import assert from "node:assert/strict";
import { entryPose, stageMarks } from "../src/seven/map.ts";
import { maps, path, dirs, pass } from "../src/roam/world.ts";
import { choosingForAssembly, locationConfirmation, people, noteText, playerMessage } from "../src/seven/client.ts";

test('集会选址：广场直接出席，去别处须确认错过表态且保留夜间擅入提醒', () => {
  const view = { phase: 'choose_location', assembly: { today: true }, time: { slot: 'evening' } };
  const away = { loc: 'L2', name: '白芷堂', reason: '夜里锁门' };
  assert.ok(choosingForAssembly(view));
  assert.equal(locationConfirmation(view, {loc:'L1'}), undefined);
  assert.match(locationConfirmation(view, away), /夜里锁门.*白芷堂.*错过.*表态/s);
  for (const change of [{assembly:null}, {phase:'act'}, {time:{slot:'morning'}}]) {
    assert.ok(!choosingForAssembly({...view, ...change}));
    assert.equal(locationConfirmation({...view, ...change}, away), away.reason);
  }
});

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
  assert.equal(playerMessage('talk',{ok:true,data:{say:'我巡过夜。',stance:'掩饰 · 谎话',cost:1,notes:['怀疑 +10']}}),'【掩饰 · 谎话】消耗 1 行动\n我巡过夜。');
  assert.equal(playerMessage('conversation',{ok:true,data:{say:'改天吧。',stance:'回避',cost:0}}),'【回避】未扣行动\n改天吧。');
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
