// 录像重放：把一串玩家操作在新局里重走一遍，用来复现人工试玩时遇到的问题。
// 同种子加同一串操作，结果必须逐位相同（用保底 agent 时）。真实模型的回复不可复现，重放只能走到分叉处。
import type { Game as GameT } from "../engine/game.ts";
import { Game } from "../engine/game.ts";
import { snapshot } from "../core/state.ts";
import { dispatch } from "./dispatch.ts";

export interface RecOp {
  op: string;
  body: Record<string, unknown>;
  /** 当时这一步是否成功，用来发现重放和现场不一致。 */
  ok?: boolean;
}

export interface ReplayResult {
  game: GameT;
  ran: number;
  /** 重放时结果和录像里不一样的步骤，非空说明这局不可复现（或代码改动改变了行为）。 */
  diverged: { index: number; op: string; recorded: boolean; got: boolean }[];
}

/** 操作结果是否算成功：endSlot 成功时没有 ok 字段，只有明确的 false 才是失败。 */
export function isOk(res: unknown): boolean {
  return (res as { ok?: boolean } | undefined)?.ok !== false;
}

/** 重放前 until 步（默认全部）。 */
export async function replayOps(root: string, seed: number, ops: readonly RecOp[], until = ops.length, overrides?: Record<string, unknown>): Promise<ReplayResult> {
  const game = await Game.start({ root, seed, fakeAgent: true, ...(overrides ? { overrides } : {}) });
  const diverged: ReplayResult["diverged"] = [];
  const n = Math.min(until, ops.length);
  for (let i = 0; i < n; i++) {
    const o = ops[i]!;
    const got = isOk(await dispatch(game, o.op, o.body));
    if (o.ok !== undefined && o.ok !== got) diverged.push({ index: i, op: o.op, recorded: o.ok, got });
  }
  return { game, ran: n, diverged };
}

/** 整局状态的指纹，比较两局是否逐位相同。 */
export function fingerprint(g: GameT): string {
  return JSON.stringify(snapshot(g.w, g.ctx.rng));
}
