// 自动玩家：按预设策略完整玩一局，记录每段数值，供迭代复盘。
// 它只通过 Game 的公开方法操作，和前端走同一条路。
import type { Game } from "../src/engine/game.ts";
import { townSuspicion, panicTown } from "../src/rules/town.ts";
import type { LocId, NpcId } from "../src/core/types.ts";
import { NPC_IDS } from "../src/core/types.ts";

export type Strategy = "idle" | "frame" | "sever" | "reckless";

export interface Row {
  day: number; slot: string; loc: string; ap: number; echo: number; danger: number; S: number; P: number;
  alive: string; maxSuspPlayer: number; note: string;
}

export interface PlayReport {
  strategy: Strategy; seed: number; result: unknown; rows: Row[]; dangerLog: unknown[]; log: string[];
  stats: Record<string, unknown>; ctxMetrics: Record<string, number>;
}

function names(g: Game): string { return NPC_IDS.filter((i) => g.w.npcs[i].alive).join(","); }

/** 本段自动玩家想去哪里。 */
function pickLoc(g: Game, s: Strategy): LocId {
  const { day, slot } = g.w;
  if (s === "idle") return "L1";
  const open = (l: LocId) => g.choices().find((c) => c.loc === l)?.open ?? false;
  if (slot === "evening" && g.ctx.cfg.world.assemblyDays.includes(day)) return "L1";
  // 路线：D1 上午广场；下午巡查所；夜里广场；D2 上午酒馆；下午广场；之后围绕集会和夜间
  if (day === 1) return slot === "morning" ? "L1" : slot === "afternoon" ? "L4" : "L1";
  if (day === 2) return slot === "morning" ? "L3" : "L1";
  if (s === "sever" && slot === "evening") {
    const t = NPC_IDS.find((i) => i === "N02" && g.w.npcs[i].alive);
    if (t && g.w.player.danger >= 40 && g.w.player.echo >= 3 && g.w.npcs[t].location) return g.w.npcs[t].location as LocId;
  }
  if (slot === "morning") return open("L3") ? "L3" : "L1";
  if (slot === "afternoon") return "L1";
  return "L1";
}

/** 本段在所选地点做的事。 */
async function act(g: Game, s: Strategy, note: string[]): Promise<void> {
  const w = g.w;
  const here = NPC_IDS.filter((i) => w.npcs[i].alive && w.npcs[i].location === w.player.location);
  const has = (id: NpcId) => here.includes(id);
  const say = (m: string) => note.push(m);
  if (s === "idle") return;
  const run = async (label: string, f: () => unknown) => { const r = (await f()) as { ok?: boolean; msg?: string } | undefined; say(`${label}:${r?.ok ? "ok" : "x"}${r?.msg ? " " + String(r.msg).slice(0, 36) : ""}`); };

  if (w.day === 1 && w.slot === "morning") {
    await run("观察公告栏", () => g.observe());
    if (has("N04")) await run("问戚守", () => g.talk({ target: "N04", kind: "probe", about: "N04", text: "那晚你在哪里？", topic: "key_night" }));
    return;
  }
  if (w.day === 1 && w.slot === "afternoon") { await run("搜查值班簿", () => g.search("O06")); return; }
  if (w.day === 1 && w.slot === "evening") {
    if (has("N02")) {
      const ev = w.evidence.find((e) => e.clueId === "K02");
      await run("对贺铁说值班簿", () => g.talk({ target: "N02", kind: "free", about: "N04", text: "值班簿空了一段，那段是戚守的班", ...(ev ? { evidenceId: ev.id } : {}), topic: "key_night", prop: "absent" }));
    }
    return;
  }
  if (w.day === 2 && w.slot === "morning") {
    await run("观察酒馆", () => g.observe());
    const ev = w.evidence.find((e) => e.clueId === "K02");
    if (has("N05") && ev) await run("给柳三娘看抄页", () => g.talk({ target: "N05", kind: "free", about: "N04", text: "你看这页值班簿", evidenceId: ev.id, gift: true }));
    return;
  }
  if (w.day === 2 && w.slot === "afternoon") {
    const ev = w.evidence.find((e) => e.clueId === "K03");
    if (has("N02") && ev) await run("对贺铁出示酒壶", () => g.talk({ target: "N02", kind: "free", about: "N04", text: "酒壶底刻着戚守的名字", evidenceId: ev.id }));
    return;
  }
  if (s === "reckless") {
    for (const id of here) { if (w.player.ap <= 0) break; await run(`指控${id}`, () => g.talk({ target: id, kind: "lie", about: here.find((x) => x !== id) ?? "N04", text: "我听说有人偷了钥匙", fabricated: true })); }
    return;
  }
  // 之后：每段做一次观察，并向最容易推动的人散布一次
  if (w.player.ap > 0) await run("观察", () => g.observe());
  const target = here.find((i) => i === "N02") ?? here[0];
  if (target && w.player.ap > 0) {
    const subj = NPC_IDS.filter((i) => i !== target && w.npcs[i].alive).sort((a, b) => (w.suspicion[`${target}>${b}`] ?? 0) - (w.suspicion[`${target}>${a}`] ?? 0))[0];
    if (subj) await run(`向${target}散布${subj}`, () => g.talk({ target, kind: "free", about: subj, text: `有人想掩盖${subj}的事`, topic: "rumor" }));
  }
}

export async function play(g: Game, s: Strategy, seed: number): Promise<PlayReport> {
  const rows: Row[] = [];
  let guard = 0;
  while (!g.w.result && guard++ < 40) {
    const note: string[] = [];
    const loc = pickLoc(g, s);
    const c = await g.chooseLocation(loc);
    if (!c.ok) await g.chooseLocation("L1");
    // 夜里已满足断弦条件则尝试
    if (s === "sever" && g.w.slot === "evening" && g.w.day >= 3) {
      const t = (["N02", "N01", "N03", "N05", "N04", "N06"] as NpcId[]).find((i) => g.w.npcs[i].alive && g.w.npcs[i].location === g.w.player.location);
      if (t) { const r = g.sever(t); note.push(`断弦${t}:${r.ok ? "成" : "败"} ${r.msg}`); }
    }
    await act(g, s, note);
    rows.push({
      day: g.w.day, slot: g.w.slot, loc: String(g.w.player.location), ap: g.w.player.ap, echo: g.w.player.echo,
      danger: g.w.player.danger, S: Math.round(townSuspicion(g.ctx) * 10) / 10, P: Math.round(panicTown(g.ctx)),
      alive: names(g), maxSuspPlayer: Math.max(...NPC_IDS.map((i) => g.w.suspicion[`${i}>PLAYER`] ?? 0)), note: note.join(" | "),
    });
    let r = await g.endSlot();
    if (r.awaitingVote) {
      // 玩家投票：被指认者是自己固定反对；否则按策略，frame 路线赞成，其余弃权
      const v = await g.vote(s === "frame" || s === "sever" ? "赞成" : "弃权");
      note.push(`集会表态:${v.msg}`);
      r = { ended: !!v.ended, log: [] };
    }
    if (r.ended) break;
  }
  return { strategy: s, seed, result: g.w.result, rows, dangerLog: g.w.dangerLog, log: g.log, stats: { ...g.rt.stats }, ctxMetrics: g.w.metrics };
}
