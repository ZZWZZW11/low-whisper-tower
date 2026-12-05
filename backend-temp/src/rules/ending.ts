// 终局（规则书 12.x）。每段结束按「玩家死亡或处置生效 → 胜利 → 到期失败」判定，只记第一个适用结果。
import type { Ctx } from "../core/ctx.ts";
import { addEvent } from "../core/log.ts";
import type { EndingId, GameResult } from "../core/types.ts";
import { deathCounts } from "./death.ts";

export const ENDING_NAMES: Record<EndingId, string> = {
  E01: "无人应钟", E02: "消息的买主", E03: "通用胜利", E04: "绞钟", E05: "出镇",
  E06: "钟停之日", E07: "新的低语者", E08: "熄灯", E09: "空镇",
};

/** 胜利计数：存活者至多 1 人，且镇民所致死亡超过死亡总数的一半。 */
export function victoryCount(ctx: Ctx): { met: boolean; total: number; byTown: number; survivors: string[] } {
  const c = deathCounts(ctx);
  const met = c.survivors.length <= 1 && c.total > 0 && c.byTown * 2 > c.total;
  return { met, total: c.total, byTown: c.byTown, survivors: c.survivors };
}

/** 选择胜利结局。同类按 E01、E02、E07、E03 的顺序取第一个满足者；全灭为 E09。 */
export function pickWinEnding(ctx: Ctx): EndingId {
  const { w, cfg } = ctx;
  const v = victoryCount(ctx);
  if (v.survivors.length === 0) return "E09";
  const s = v.survivors[0]!;
  if (s === "N01" && w.player.ledgerToAssembly) return "E01";
  if (s === "N05" && (w.player.purchases["N05"] ?? 0) >= (cfg.p.endings.buyMin as number)) return "E02";
  if (s === "N06" && w.npcs.N06.corruption === 2 && cfg.p.corruption.enabled) return "E07";
  return "E03";
}

function finish(ctx: Ctx, outcome: GameResult["outcome"], ending: EndingId, reason: string): GameResult {
  const { w } = ctx;
  const res: GameResult = {
    outcome, ending, reason, victoryCountMet: victoryCount(ctx).met, day: w.day, slot: w.slot,
  };
  w.result = res;
  w.phase = "ended";
  addEvent(w, { kind: "ending", actor: "SYSTEM", text: `${ending} ${ENDING_NAMES[ending]}：${reason}`, visibility: "public" });
  return res;
}

/**
 * 段末检查。last 为真表示这是第 7 天晚上结算完毕。
 * 返回结果；游戏未结束返回 null。
 */
export function checkEnding(ctx: Ctx, last: boolean): GameResult | null {
  const { w } = ctx;
  if (w.result) return w.result;
  // 同类按 E04、E05、E08 顺序取第一个满足者（规则书 12.3）：集会处置先于夜间致死。
  if (w.pendingFail) return finish(ctx, "失败", w.pendingFail.ending, w.pendingFail.reason);
  if (!w.player.alive) return finish(ctx, "失败", "E08", "夜里被袭击致死");
  const v = victoryCount(ctx);
  if (v.met) return finish(ctx, "胜利", pickWinEnding(ctx), `存活 ${v.survivors.length} 人，镇民所致 ${v.byTown}/${v.total}`);
  if (last) return finish(ctx, "失败", "E06", "第七天结束，钟停了");
  return null;
}
