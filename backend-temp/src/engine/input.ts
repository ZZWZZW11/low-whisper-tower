// 输入校验（信任边界）。Game 的各入口先过这里，再进规则层。
// 只检查「形状」：编号是否存在、文本长度、证据是否在玩家手里、地点是否存在。
// 「对象是否还活着」这类状态规则留在各自的引擎文件里。
// 返回 null 表示通过，否则是给玩家看的失败原因。错误信息不回显玩家输入，避免把超长文本原样塞回响应。
import type { Ctx } from "../core/ctx.ts";
import { NPC_IDS } from "../core/types.ts";
import type { ActResult } from "./actions.ts";
import { fail } from "./actions.ts";

export type Check = string | null;

/** 依次取第一个失败原因，转成 ActResult；全部通过返回 null。 */
export function firstError(...checks: Check[]): ActResult | null {
  const msg = checks.find((c) => c !== null);
  return msg ? fail(msg) : null;
}

/** 必须是 N01–N06 之一。 */
export function npcIdError(id: unknown): Check {
  return typeof id === "string" && (NPC_IDS as readonly string[]).includes(id) ? null : "没有这个人";
}

/** 话题人物：可以不填，可以是 PLAYER（等于没有话题），否则必须是 NPC 编号。 */
export function aboutError(about: unknown): Check {
  if (about === undefined || about === null || about === "" || about === "PLAYER") return null;
  return npcIdError(about);
}

/** 玩家输入的文本不超过 input.maxTextLen 个字（按字符数，不按字节）。 */
export function textError(ctx: Ctx, ...texts: (string | undefined)[]): Check {
  const max = ctx.cfg.p.input.maxTextLen as number;
  for (const t of texts) {
    if (t === undefined) continue;
    if (typeof t !== "string") return "文本格式不对";
    // UTF-16 长度不超过上限时字符数必然不超过，先短路，避免对超长串做展开
    if (t.length > max && [...t].length > max) return `话太长了，最多 ${max} 个字`;
  }
  return null;
}

/** 取值必须在给定的枚举里（对话类型、钥匙处理方式、投票选项）。 */
export function oneOfError(v: unknown, allowed: readonly string[], msg: string): Check {
  return typeof v === "string" && allowed.includes(v) ? null : msg;
}

/** 出示或销毁的证据必须是玩家手里有的、没被毁掉的。 */
export function evidenceError(ctx: Ctx, evId: string | undefined): Check {
  if (evId === undefined || evId === "") return null;
  const ev = ctx.w.evidence.find((e) => e.id === evId);
  return ev && !ev.destroyed && ev.knownBy.includes("PLAYER") ? null : "你没有这条证据";
}

/** 地点必须是配置里有的。用 hasOwn，避免 constructor、__proto__ 这类原型上的键通过。 */
export function locationError(ctx: Ctx, loc: unknown): Check {
  return typeof loc === "string" && Object.hasOwn(ctx.cfg.locById, loc) ? null : "没有这个地点";
}
