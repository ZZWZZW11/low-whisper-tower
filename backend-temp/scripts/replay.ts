// 重放人工试玩的录像，停在指定位置并打印内部状态，用来定位问题。
// 用法：node scripts/replay.ts <录像.jsonl> [--note N | --until N] [--json]
//   不带参数：重放到最后；--note N：停在第 N 条（从 1 数）标记处；--until N：只重放前 N 步操作。
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { replayOps } from "../src/api/replay.ts";
import type { RecOp } from "../src/api/replay.ts";
import { townSuspicion } from "../src/rules/town.ts";
import { NPC_IDS } from "../src/core/types.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = process.argv[2];
if (!file) { console.error("用法：node scripts/replay.ts <录像.jsonl> [--note N | --until N]"); process.exit(1); }
const arg = (k: string) => { const i = process.argv.indexOf(k); return i >= 0 ? Number(process.argv[i + 1]) : undefined; };

const lines = readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
const start = lines.find((l) => l["t"] === "start");
if (!start) { console.error("录像里没有 start 记录"); process.exit(1); }
if (start["real"]) console.error("提示：这局用了真实模型，NPC 的回复无法复现，下面的重放用保底 agent，可能和现场不同。");

const ops: RecOp[] = [];
const notes: { text: string; opIndex: number; at: string; dev: unknown }[] = [];
for (const l of lines) {
  if (l["t"] === "op") ops.push({ op: String(l["op"]), body: (l["body"] ?? {}) as Record<string, unknown>, ok: l["ok"] as boolean });
  if (l["t"] === "note") notes.push({ text: String(l["text"]), opIndex: ops.length, at: String(l["at"]), dev: l["dev"] });
}

const noteNo = arg("--note");
let until = arg("--until") ?? ops.length;
if (noteNo !== undefined) {
  const n = notes[noteNo - 1];
  if (!n) { console.error(`没有第 ${noteNo} 条标记，共 ${notes.length} 条`); process.exit(1); }
  until = n.opIndex;
}

console.log(`录像 ${file}\n种子 ${String(start["seed"])}，共 ${ops.length} 步操作，${notes.length} 条标记`);
notes.forEach((n, i) => console.log(`  标记 ${i + 1}（第 ${n.opIndex} 步后，${n.at}）：${n.text}`));

const r = await replayOps(root, Number(start["seed"]), ops, until);
const g = r.game, w = g.w;
console.log(`\n重放 ${r.ran} 步，现在 D${w.day} ${w.slot}，阶段 ${w.phase}${w.result ? `，已终局 ${w.result.ending}` : ""}`);
console.log(r.diverged.length ? `⚠ ${r.diverged.length} 步结果与录像不一致（首个：第 ${r.diverged[0]!.index + 1} 步 ${r.diverged[0]!.op}），这局不可复现` : "✓ 每一步结果都与录像一致");

if (process.argv.includes("--json")) { console.log(JSON.stringify({ day: w.day, slot: w.slot, player: w.player, suspicion: w.suspicion, psyche: Object.fromEntries(NPC_IDS.map((i) => [i, w.npcs[i].psyche])) }, null, 1)); process.exit(0); }

console.log(`\n玩家：AP ${w.player.ap} 余音 ${w.player.echo} 危险 ${w.player.danger} 位置 ${String(w.player.location)}，小镇怀疑 S=${townSuspicion(g.ctx).toFixed(1)}`);
console.log("NPC：编号 存活 位置 恐惧F 愧疚G 欲望D 压力P 拉拢");
for (const i of NPC_IDS) { const n = w.npcs[i]; console.log(`  ${i} ${n.alive ? (n.fled ? "逃" : "活") : "死"} ${String(n.location).padEnd(4)} ${n.psyche.F} ${n.psyche.G} ${n.psyche.D} ${n.psyche.P} ${n.corruption}`); }
console.log("怀疑（行=观察者 列=对象，≥30 才显示）：");
for (const a of NPC_IDS) console.log(`  ${a}: ` + [...NPC_IDS, "PLAYER"].filter((t) => t !== a).map((t) => { const s = w.suspicion[`${a}>${t}`] ?? 0; return s >= 30 ? `${t}=${s}` : ""; }).filter(Boolean).join(" "));
console.log("最近危险值变化：");
for (const d of w.dangerLog.slice(-8)) console.log(`  D${d.day}${d.slot[0]} ${d.delta > 0 ? "+" : ""}${d.delta} → ${d.after}  ${d.why}`);
console.log("最近事件：");
for (const e of w.events.slice(-12)) console.log(`  D${e.day}${e.slot[0]} [${e.kind}] ${e.text}`);
