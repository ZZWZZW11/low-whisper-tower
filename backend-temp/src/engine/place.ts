// NPC 选址（规则书 2.3、4.4）。优先级：自保 > 查证 > 公职 > 日程。
import type { Ctx } from "../core/ctx.ts";
import { aliveNpcs, getSusp } from "../core/state.ts";
import type { LocId, NpcId, Slot } from "../core/types.ts";
import { NPC_IDS } from "../core/types.ts";
import { questionThreshold } from "../rules/suspicion.ts";
import { current, settlementChoices } from './social.ts';

export const RESIDENT: Partial<Record<LocId, NpcId[]>> = { L2: ["N03"], L5: ["N01"] };

export function locIsOpen(ctx: Ctx, loc: LocId, day = ctx.w.day, slot: Slot = ctx.w.slot): boolean {
  const l = ctx.cfg.locById[loc];
  if (!l) return false;
  if (l.closedMorning && slot === "morning") return false;
  const until = ctx.w.closedUntil[loc];
  if (until !== undefined && day <= until) return false;
  return true;
}

/** 玩家可选的地点。夜间 L2、L5 锁门，只有擅入一条路，由调用方处理。 */
export function playerChoices(ctx: Ctx): { loc: LocId; open: boolean; reason?: string }[] {
  const { w, cfg } = ctx;
  return cfg.world.locations.map((l) => {
    if (!locIsOpen(ctx, l.id as LocId)) return { loc: l.id as LocId, open: false, reason: l.closedMorning && w.slot === "morning" ? "晨雾封路" : "封闭" };
    if (l.nightLocked && w.slot === "evening") return { loc: l.id as LocId, open: true, reason: "夜里锁门，擅入会被记一笔" };
    return { loc: l.id as LocId, open: true };
  });
}

export function scheduleLoc(ctx: Ctx, id: NpcId, day: number, slot: Slot): LocId {
  const c = ctx.cfg.npcById[id]!;
  return (c.scheduleOverride?.[`D${day}`]?.[slot] ?? c.schedule[slot]) as LocId;
}

/** 其他人最少的、对该角色开放的地点，用于回避。 */
function quietPlace(ctx: Ctx, id: NpcId, taken: Record<string, number>): LocId {
  const opts: LocId[] = ["L6", "L2"].filter((l) => locIsOpen(ctx, l as LocId)) as LocId[];
  const ok = opts.filter((l) => !(ctx.cfg.locById[l]?.nightLocked && ctx.w.slot === "evening" && !(RESIDENT[l] ?? []).includes(id)));
  const pool = ok.length ? ok : (["L1"] as LocId[]);
  return pool.slice().sort((a, b) => (taken[a] ?? 0) - (taken[b] ?? 0) || a.localeCompare(b))[0]!;
}

/** 给每名存活 NPC 定本段位置并记录原因。集会晚上出席者去广场。 */
export function placeNpcs(ctx: Ctx): void {
  const { w, cfg } = ctx;
  const taken: Record<string, number> = {};
  const publicEvent = w.events.some((e) => e.kind === "death" && e.tick > w.tick - 6);
  for (const id of NPC_IDS) {
    const n = w.npcs[id];
    if (!n.alive || n.fled) { n.location = null; continue; }
    const base = scheduleLoc(ctx, id, w.day, w.slot);
    let loc = base;
    let why = "日程";
    const threatened = (w.flags[`threat:${id}`] as number | undefined) === w.day;
    // ① 自保：被人点了自己的秘密且恐惧 ≥50，或恐惧 ≥70，去没人的地方
    if ((threatened && n.psyche.F >= 50) || n.psyche.F >= (cfg.p.psyche.flee as number)) {
      loc = quietPlace(ctx, id, taken); why = "自保：回避";
    } else {
      // ② 查证：怀疑某人 ≥ 门槛，去其日程所在地
      const th = questionThreshold(ctx, id);
      let best: { t: NpcId; s: number } | null = null;
      for (const t of aliveNpcs(w)) {
        if (t === id) continue;
        const s = getSusp(w, id, t);
        if (s >= th && (!best || s > best.s)) best = { t, s };
      }
      if (best) {
        const tl = scheduleLoc(ctx, best.t, w.day, w.slot);
        if (tl !== base && locIsOpen(ctx, tl)) { loc = tl; why = `查证：去找${best.t}`; }
      } else if (publicEvent && w.slot === "morning" && (id === "N01" || id === "N02")) {
        loc = "L1"; why = "公职：出了人命，去广场";
      }
    }
    if(!why.startsWith('自保')) {
      const visit=[...settlementChoices(ctx,id,'verify'),...settlementChoices(ctx,id,'introduce')][0];
      if(visit && visit.target!=='PLAYER') {loc=scheduleLoc(ctx,visit.target,w.day,w.slot);why='赴约核实';}
      else if(id==='N02' && current(ctx,id,'ledger') && w.slot!=='evening') {loc='L5';why='陪同查账';}
    }
    if (!locIsOpen(ctx, loc)) { loc = base; why = "日程（改道地点关闭）"; }
    if (!locIsOpen(ctx, loc)) loc = "L1";
    // 夜里锁门：非住户进不去，退回广场
    const lr = cfg.locById[loc];
    if (lr?.nightLocked && w.slot === "evening" && !(RESIDENT[loc] ?? []).includes(id)) loc = "L1";
    n.location = loc;
    taken[loc] = (taken[loc] ?? 0) + 1;
    w.npcPlan[id] = { loc, behavior: "STAY", reason: why, source: "rule" };
  }
}

/** F03：柳三娘已得知阿朔将自首，夜里去阿朔所在地点（夜间 2：行动者须掌握目标位置）。 */
export function f03Approach(ctx: Ctx): void {
  const { w } = ctx;
  if (w.slot !== "evening" || !w.flags["f03Knows"] || w.flags["f03Done"]) return;
  const a = w.npcs.N06;
  const l = w.npcs.N05;
  if (!a.alive || !l.alive || !a.location) return;
  l.location = a.location;
  const p = w.npcPlan.N05;
  if (p) { p.loc = a.location; p.reason = "夜里去找阿朔"; }
}

/** 集会晚上：出席者强制到广场；缺席者保留原位。 */
export function moveAttendees(ctx: Ctx): void {
  const plan = ctx.w.assemblyPlan;
  if (!plan) return;
  for (const id of plan.attending) {
    const n = ctx.w.npcs[id];
    if (!n.alive || n.fled) continue;
    n.location = ctx.cfg.world.assemblyLocation;
    const p = ctx.w.npcPlan[id];
    if (p) { p.loc = n.location; p.reason = "出席集会"; }
  }
}
