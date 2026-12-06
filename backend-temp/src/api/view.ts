// 玩家可见视图（规则书 16 块「信息展示边界」）。
// 只给玩家有权知道的东西：自己的资源、在场 NPC 和按距离采样的气泡、公告、线索簿、自己持有的证据。
// 不含：NPC 私有怀疑数值、后台对白、未揭晓的事实。终局后才给因果链。
import { npcsHere, distTo } from "../engine/scene.ts";
import { bubbleAt } from "../engine/bubble.ts";
import { conversationView } from '../engine/conversation.ts';
import type { Game } from "../engine/game.ts";
import { isAssemblyDay } from "../engine/assembly.ts";
import { NPC_IDS } from "../core/types.ts";
import type { LocId, NpcId } from "../core/types.ts";
import { fieldView } from '../engine/threads/fieldwork.ts';

export interface PlayerView {
  fieldwork:ReturnType<typeof fieldView>;
  /** Maximum player text length in Unicode code points. */
  textLimit: number;
  version: number;
  time: { day: number; slot: string; slotName: string };
  phase: string;
  player: { location: LocId | null; locationName: string; ap: number; echo: number; danger: number; alive: boolean };
  choices: { loc: LocId; name: string; open: boolean; reason?: string }[];
  here: { id: NpcId; name: string; title: string; distance: number; bondLevel: number; bubble: { mood: string; detail: string; text: string } }[];
  scene: { id: string; a: string; b: string; distance: number; lines: string[] | null; caught: boolean; joined: boolean }[];
  announcements: { day: number; slot: string; text: string }[];
  clueBook: { id: string; text: string; source: string; day: number; slot: string }[];
  evidence: { id: string; kind: string; text: string; pointsTo: string; forged: boolean }[];
  assembly: { today: boolean; atAssembly: boolean; awaitingVote: boolean; accused?: string; accuser?: string } | null;
  actions: string[];
  result: null | { outcome: string; ending: string; endingName: string; reason: string; victoryCountMet: boolean; chain: string[]; lies: string[]; casualties: string[] };
}

const SLOT_NAME: Record<string, string> = { morning: "上午", afternoon: "下午", evening: "晚上" };

export function playerView(g: Game): PlayerView {
  const { w, cfg } = g.ctx;
  const loc = w.player.location;
  const here = w.phase === "choose_location" ? [] : npcsHere(g.ctx).map((id) => {
    const d = distTo(g.ctx, id);
    const b = bubbleAt(g.ctx, id, d);
    return { id, name: cfg.npcById[id]!.name, title: cfg.npcById[id]!.title, distance: d, bondLevel: w.npcs[id].corruption, conversation:conversationView(g.ctx,id), bubble: { mood: b.mood, detail: b.detail, text: b.text } };
  });
  const actions: string[] = [];
  if (!w.result) {
    if (w.phase === "choose_location") actions.push("choose");
    else if (w.phase === "assembly_vote") actions.push("vote");
    else {
      actions.push("observe", "talk", "end");
      if (g.canFileLedger()) actions.push('file_ledger');
      if (w.player.ap >= 2) actions.push("search");
      if (w.player.echo >= 1) actions.push("listen");
      if (w.slot === "evening" && w.player.danger >= cfg.p.abilities.sever.dangerMin && w.player.echo >= cfg.p.abilities.sever.echoCost) actions.push("sever");
      if (loc === "L3") actions.push("board");
      if (w.player.lastClaimId && w.player.echo >= cfg.p.abilities.echo.echoCost) actions.push("echo");
      if (cfg.p.corruption.enabled && here.some((n) => cfg.npcById[n.id]!.corruptible && w.npcs[n.id].corruption < 2)) actions.push("corrupt");
      if (here.some((n) => w.npcs[n.id].corruption >= 2)) actions.push("false_witness");
    }
  }
  const pending = w.assembly?.pending;
  const view: PlayerView = {
    fieldwork:fieldView(g.ctx),
    textLimit: cfg.p.input.maxTextLen as number,
    version: w.stateVersion,
    time: { day: w.day, slot: w.slot, slotName: SLOT_NAME[w.slot] ?? w.slot },
    phase: w.phase,
    player: { location: loc, locationName: loc ? cfg.locById[loc]?.name ?? "" : "", ap: w.player.ap, echo: w.player.echo, danger: w.player.danger, alive: w.player.alive },
    choices: g.choices().map((c) => ({ loc: c.loc, name: cfg.locById[c.loc]?.name ?? c.loc, open: c.open, ...(c.reason ? { reason: c.reason } : {}) })),
    here,
    scene: w.phase === "choose_location" ? [] : w.scene.map((t) => ({ id: t.id, a: cfg.npcById[t.a]!.name, b: cfg.npcById[t.b]!.name, distance: Math.min(distTo(g.ctx, t.a), distTo(g.ctx, t.b)), lines: t.eavesdropped || t.joined ? t.lines : null, caught: t.caught, joined: t.joined })),
    announcements: w.announcements.slice(-8),
    clueBook: w.clueBook.slice(-30),
    evidence: w.evidence.filter((e) => e.knownBy.includes("PLAYER") && !e.destroyed).map((e) => ({ id: e.id, kind: e.kind, text: e.text, pointsTo: e.pointsTo, forged: e.forged })),
    assembly: isAssemblyDay(g.ctx) || w.phase === "assembly_vote" ? {
      today: true, atAssembly: w.playerAtAssembly, awaitingVote: w.phase === "assembly_vote",
      ...(pending ? { accused: String(pending.accused), accuser: String(pending.accuser) } : {}),
    } : null,
    actions,
    result: null,
  };
  if (w.result) {
    const chain = w.events.filter((e) => e.kind === "death" || e.kind === "leave").map((e) => {
      const a = e.attribution;
      return `D${e.day}${SLOT_NAME[e.slot]}：${e.text}（${a?.source ?? "?"}，${a?.actionId ?? ""}）`;
    });
    const names = NPC_IDS.filter((i) => !w.npcs[i].alive).map((i) => cfg.npcById[i]!.name);
    view.result = {
      outcome: w.result.outcome, ending: w.result.ending, endingName: ENDING_TEXT[w.result.ending] ?? w.result.ending,
      reason: w.result.reason, victoryCountMet: w.result.victoryCountMet, chain, lies: w.player.lies.map((l) => l.text), casualties: names,
    };
  }
  return view;
}

const ENDING_TEXT: Record<string, string> = {
  E01: "无人应钟", E02: "消息的买主", E03: "通用胜利", E04: "绞钟", E05: "出镇", E06: "钟停之日", E07: "新的低语者", E08: "熄灯", E09: "空镇",
};
