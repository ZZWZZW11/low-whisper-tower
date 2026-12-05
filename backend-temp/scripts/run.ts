// 跑一局并把结果写进 runs/，同时打印每段的数值表。用法：node scripts/run.ts [策略] [种子]
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Game } from "../src/engine/game.ts";
import { play } from "./autoplay.ts";
import type { Strategy } from "./autoplay.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const strategy = (process.argv[2] ?? "frame") as Strategy;
const seed = Number(process.argv[3] ?? 1);
const overrides = process.argv[4] ? (JSON.parse(process.argv[4]) as Record<string, unknown>) : undefined;

const g = await Game.start({ root, seed, ...(overrides ? { overrides } : {}) });
const rep = await play(g, strategy, seed);

mkdirSync(join(root, "runs"), { recursive: true });
const out = join(root, "runs", `${strategy}-s${seed}.json`);
writeFileSync(out, JSON.stringify(rep, null, 2));

console.log(`策略 ${strategy} 种子 ${seed}`);
console.log("日段 地点 AP 余音 危险 S P  存活 | 最高对玩家怀疑 | 行动");
for (const r of rep.rows) console.log(`D${r.day}${r.slot[0]} ${r.loc} ${r.ap} ${r.echo} ${String(r.danger).padStart(3)} ${String(r.S).padStart(5)} ${String(r.P).padStart(3)}  ${r.alive} | ${r.maxSuspPlayer} | ${r.note}`);
console.log("结果", JSON.stringify(rep.result));
console.log("日志", out);
