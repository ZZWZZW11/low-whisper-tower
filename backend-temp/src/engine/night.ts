// 夜间与群体事件（规则书 夜间 1–5、11.3、11.4、F03）。
// 顺序（decisions.md 第 13 条）：集会 → 群体事件（私刑、暴动、逃亡）→ 个人夜袭。
import type { Ctx } from "../core/ctx.ts";
import { addEvent } from "../core/log.ts";
import { aliveNpcs, getSusp } from "../core/state.ts";
import type { LocId, NpcId } from "../core/types.ts";
import { NPC_IDS } from "../core/types.ts";
import { banishNpc, killNpc, present } from "../rules/death.ts";
import { addPsyche } from "../rules/psyche.ts";
import { addSusp, mostSuspected } from "../rules/suspicion.ts";
import { addDanger, panicShift, townSuspicion } from "../rules/town.ts";

/** 私刑：某镇民被其他人平均怀疑 ≥80、S≥55，且当晚无集会。 */
export function lynch(ctx: Ctx, hadAssembly: boolean): boolean {
  const { w, cfg } = ctx;
  if (hadAssembly || w.slot !== "evening") return false;
  const t = cfg.p.town.lynch;
  const shift = panicShift(ctx);
  const s = townSuspicion(ctx);
  const top = mostSuspected(ctx);
  if (!top || top.avg < t.avgSuspicion - shift || s < t.S - shift) return false;
  const loc = (w.npcs[top.id].location ?? "L1") as LocId;
  killNpc(ctx, { victim: top.id, source: "集体", actionId: "LYNCH", actor: "SYSTEM", location: loc, result: "围堵致死", text: `${cfg.npcById[top.id]?.name}被镇民围堵，没能活下来`, playerPresent: w.player.location === loc });
  return true;
}

/** 暴动：S≥70 且存活 ≥4。镇民冲击镇公所，怀疑最高者死亡，镇公所封闭 1 日。 */
export function riot(ctx: Ctx): boolean {
  const { w, cfg } = ctx;
  const t = cfg.p.town.riot;
  const shift = panicShift(ctx);
  if (aliveNpcs(w).length < t.alive || townSuspicion(ctx) < t.S - shift) return false;
  const top = mostSuspected(ctx);
  if (!top) return false;
  w.closedUntil.L5 = w.day + 1;
  killNpc(ctx, { victim: top.id, source: "集体", actionId: "RIOT", actor: "SYSTEM", location: "L5", result: "暴动致死", text: `暴动冲击镇公所，${cfg.npcById[top.id]?.name}死于混乱`, playerPresent: w.player.location === "L5" });
  return true;
}

/** 逃亡：某人恐惧 ≥80 且对某人怀疑 ≥60。离镇，仍算存活。 */
export function flee(ctx: Ctx): NpcId[] {
  const { w, cfg } = ctx;
  const t = cfg.p.town.flee;
  const out: NpcId[] = [];
  for (const id of aliveNpcs(w)) {
    if (w.npcs[id].psyche.F < t.fear - panicShift(ctx)) continue;
    const high = NPC_IDS.some((o) => o !== id && w.npcs[o].alive && getSusp(w, id, o) >= t.suspicion) || getSusp(w, id, "PLAYER") >= t.suspicion;
    if (!high) continue;
    banishNpc(ctx, id, `${cfg.npcById[id]?.name}连夜逃离了寂钟镇`, (w.npcs[id].location ?? "L1") as LocId, "集体");
    out.push(id);
  }
  return out;
}

/** F03：柳三娘灭口阿朔。四项条件同时满足即成功，100%，没有失败路径。玩家在场也算第三者。 */
export function f03(ctx: Ctx): boolean {
  const { w, cfg } = ctx;
  const f = cfg.p.night.f03;
  if (w.flags["f03Done"]) return false;
  const a = w.npcs.N06;
  const l = w.npcs.N05;
  if (!a.alive || !l.alive || w.npcs.N04.alive) return false;
  if (a.psyche.G < f.guilt) return false;
  if (!w.flags["f03Knows"]) return false; // 柳三娘得知阿朔将自首：见 learnConfession
  if (!a.location || a.location !== l.location) return false;
  const third = present(ctx, a.location, "N06").filter((i) => i !== "N05").length > 0 || w.player.location === a.location;
  if (third) return false;
  w.flags["f03Done"] = true;
  killNpc(ctx, { victim: "N06", source: "镇民", actionId: "F03", actor: "N05", location: a.location, result: "灭口", text: "阿朔在夜里被人灭口", witnesses: ["N05"] });
  return true;
}

/** 柳三娘得知阿朔将自首：阿朔愧疚达线，且柳三娘知道 S04（她开局就知道）。每个夜晚前检查一次。 */
export function learnConfession(ctx: Ctx): void {
  const { w, cfg } = ctx;
  const a = w.npcs.N06;
  if (a.alive && w.npcs.N05.alive && !w.npcs.N04.alive && a.psyche.G >= cfg.p.night.f03.guilt && !w.flags["f03Knows"]) {
    w.flags["f03Knows"] = true;
    addEvent(w, { kind: "learn", actor: "N05", target: "N06", location: "L3", text: "柳三娘察觉阿朔想自首", visibility: "private", knownBy: ["N05"] });
  }
}

function attackRate(ctx: Ctx, loc: LocId): number {
  const n = ctx.cfg.p.night;
  const watchman = !ctx.w.flags.offWatch && ctx.w.npcs.N04.alive && ctx.w.npcs.N04.location === loc;
  return Math.max(n.rateFloor, n.attackRate - (watchman ? n.watchmanPenalty : 0));
}

/** 个人夜袭：怀疑 ≥85，或软肋被触发且欲望 ≥70。同一目标两起袭击：怀疑更高者先，后者落空。 */
export function nightAttacks(ctx: Ctx): void {
  const { w, cfg, rng } = ctx;
  const n = cfg.p.night;
  // Both residents committed while alive. Resolve reciprocal choices as one
  // event before testing either participant's survival or checking an ending.
  const remaining=aliveNpcs(w);
  if(remaining.length===2) {
    const [a,b]=remaining as [NpcId,NpcId];
    const ca=w.npcs[a].social?.findLast(p=>p.kind==='confront'&&p.target===b&&p.day===w.day&&p.status==='pending');
    const cb=w.npcs[b].social?.findLast(p=>p.kind==='confront'&&p.target===a&&p.day===w.day&&p.status==='pending');
    const loc=w.npcs[a].location;
    if(ca && cb && loc && loc===w.npcs[b].location) {
      ca.status=cb.status='kept';
      for(const [actor,victim] of [[a,b],[b,a]] as const) killNpc(ctx,{actor,victim,location:loc,source:'镇民',actionId:'MUTUAL',result:'同时对峙',text:`${cfg.npcById[victim]!.name}在双方都没有退让的对峙中倒下`,playerPresent:w.player.location===loc});
      return;
    }
  }
  type Plan = { by: NpcId; target: NpcId | "PLAYER"; s: number };
  const plans: Plan[] = [];
  for (const id of aliveNpcs(w)) {
    const me = w.npcs[id];
    if (!me.location || id === "N05" && w.flags["f03Knows"] && !w.flags["f03Done"] && w.npcs.N06.alive && w.npcs.N06.psyche.G >= n.f03.guilt) continue;
    let best: { t: NpcId | "PLAYER"; s: number } | null = null;
    for (const t of [...NPC_IDS, "PLAYER"] as (NpcId | "PLAYER")[]) {
      if (t === id) continue;
      if(t==='PLAYER' && me.social?.some(p=>p.kind==='truce' && p.status==='pending' && p.day===w.day)) continue;
      if (t !== "PLAYER" && !w.npcs[t].alive) continue;
      const tl = t === "PLAYER" ? w.player.location : w.npcs[t].location;
      if (tl !== me.location) continue;
      const s = getSusp(w, id, t);
      const desire = me.psyche.D >= n.attackDesire && w.flags[`threat:${id}`] === w.day;
      if (s >= n.attackSuspicion || desire) if (!best || s > best.s) best = { t, s };
    }
    if (best) plans.push({ by: id, target: best.t, s: best.s });
  }
  plans.sort((a, b) => b.s - a.s || a.by.localeCompare(b.by));
  const taken = new Set<string>();
  for (const p of plans) {
    if (!w.npcs[p.by].alive) continue;
    const loc = w.npcs[p.by].location as LocId;
    if (taken.has(String(p.target))) { addEvent(w, { kind: "miss", actor: p.by, target: p.target, location: loc, text: "扑空：目标已被别人先动手", visibility: "private", knownBy: [p.by] }); continue; }
    if (p.target !== "PLAYER" && !w.npcs[p.target].alive) continue;
    taken.add(String(p.target));
    if (!rng.chance(attackRate(ctx, loc))) {
      addEvent(w, { kind: "attack_fail", actor: p.by, target: p.target, location: loc, text: `${cfg.npcById[p.by]?.name}袭击失败`, visibility: "present", knownBy: [p.by, ...(p.target === "PLAYER" ? ["PLAYER" as const] : [p.target])] });
      if (p.target === "PLAYER") { addSusp(ctx, p.by, "PLAYER", 0); }
      continue;
    }
    if (p.target === "PLAYER") { w.player.alive = false; addEvent(w, { kind: "player_killed", actor: p.by, location: loc, text: `${cfg.npcById[p.by]?.name}在夜里杀死了你`, visibility: "present", knownBy: [p.by, "PLAYER"] }); continue; }
    const wit = rng.chance(w.npcs.N04.alive && w.npcs.N04.location === loc ? n.witnessWatchman : n.witnessOther) ? present(ctx, loc, p.target).filter((i) => i !== p.by) : [];
    killNpc(ctx, { victim: p.target, source: "镇民", actionId: "B05", actor: p.by, location: loc, result: "袭击致死", text: `${cfg.npcById[p.target]?.name}在夜里被${cfg.npcById[p.by]?.name}杀死`, witnesses: [p.by, ...wit], playerPresent: w.player.location === loc });
  }
}

/** 断弦：夜间，余音 3，危险值 ≥40，目标同地点，每夜 1 次，80% 成功。 */
export function sever(ctx: Ctx, target: NpcId): { ok: boolean; msg: string } {
  const { w, cfg, rng } = ctx;
  const a = cfg.p.abilities.sever;
  if (w.slot !== "evening") return { ok: false, msg: "断弦只能在夜里使用" };
  if (w.player.severUsedTonight) return { ok: false, msg: "今晚已经用过断弦" };
  if (w.player.danger < a.dangerMin) return { ok: false, msg: `危险值不足（${w.player.danger}/${a.dangerMin}）` };
  if (w.player.echo < a.echoCost) return { ok: false, msg: `余音不足（${w.player.echo}/${a.echoCost}）` };
  if (!w.npcs[target].alive || w.npcs[target].location !== w.player.location) return { ok: false, msg: "目标不在这里" };
  w.player.echo -= a.echoCost;
  w.player.severUsedTonight = true;
  const loc = w.player.location as LocId;
  if (rng.chance(a.successRate)) {
    killNpc(ctx, { victim: target, source: "玩家", actionId: "A08", actor: "PLAYER", location: loc, result: "断弦致死", text: `${cfg.npcById[target]?.name}在夜里无声倒下`, playerPresent: true });
    return { ok: true, msg: `${cfg.npcById[target]?.name}的弦断了` };
  }
  addSusp(ctx, target, "PLAYER", a.failSuspicion, `sever:${w.tick}`);
  addDanger(ctx, cfg.p.danger.severFail as number, "断弦失败");
  addPsyche(ctx, target, { F: 10 });
  addEvent(w, { kind: "sever_fail", actor: "PLAYER", target, location: loc, text: `${cfg.npcById[target]?.name}看见了黑影`, visibility: "present", knownBy: [target, "PLAYER"] });
  return { ok: false, msg: "断弦失败，对方看见了黑影" };
}
