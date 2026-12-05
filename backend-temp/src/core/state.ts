// 建局、编号、快照。世界状态只由规则层修改。
import type { Config } from "./config.ts";
import { Rng } from "./rng.ts";
import { NPC_IDS, pairKey } from "./types.ts";
import type { Actor, NpcId, NpcState, World } from "./types.ts";

export function createWorld(cfg: Config, seed: number): World {
  const p = cfg.p;
  const npcs = {} as Record<NpcId, NpcState>;
  for (const n of cfg.npcs) {
    npcs[n.id] = {
      id: n.id, alive: true, fled: false, detained: false, location: null,
      psyche: { ...n.psyche }, psycheStart: { ...n.psyche },
      corruption: 0, corruptionMethods: [], bondGiven: 0, todos: [], retoldThisSlot: 0,
    };
  }
  const suspicion: Record<string, number> = {};
  const trust: Record<string, number> = {};
  const suspInit: Record<string, number> = {};
  for (const a of NPC_IDS) {
    for (const b of NPC_IDS) {
      if (a === b) continue;
      suspicion[pairKey(a, b)] = cfg.defaultSusp;
      trust[pairKey(a, b)] = cfg.defaultTrust;
    }
    suspicion[pairKey(a, "PLAYER")] = cfg.defaultSuspPlayer;
    trust[pairKey(a, "PLAYER")] = cfg.defaultTrust;
  }
  for (const t of cfg.trustInit) trust[pairKey(t.from, t.to)] = t.value;
  for (const s of cfg.suspInit) suspicion[pairKey(s.from, s.to)] = s.value;
  for (const k of Object.keys(suspicion)) suspInit[k] = suspicion[k] as number;

  return {
    seed, day: 1, slot: "morning", tick: 0, stateVersion: 0,
    npcs,
    player: {
      location: "L1", ap: p.player.apPerSlot, echo: p.player.echoStart, danger: p.player.dangerStart, alive: true,
      cooldown: {}, severUsedTonight: false, listensThisSlot: 0, talksThisSlot: {},
      purchases: {}, purchasedThisSlot: {}, lies: [], ledgerToAssembly: false, joinRounds: 0, lastClaimId: null, echoPending: null,
    },
    suspicion, trust, accusedPairs: {},
    events: [], claims: [], evidence: [], beliefs: [], memories: [],
    assembly: null, keyHolder: "O08", announcements: [], clueBook: [],
    result: null, clockFixed: false, nightDone: {}, requestLog: {}, budgetUsed: {},
    counters: { E: 0, C: 0, V: 0, B: 0, M: 0, T: 0 },
    suspInit, suspSources: {}, dangerLog: [], pendingAnnouncements: [], tavernRumors: [], traces: [],
    closedUntil: {}, phase: "act", npcDist: {}, npcPlan: {}, scene: [], board: [], clueState: Object.fromEntries(cfg.content.clues.map((k) => [k.id, "present"])), assemblyPlan: null, voteQueue: [],
    playerAtAssembly: false, adopted: [], metrics: {}, randomEventDay: 0, pendingFail: null, flags: {}, contradictions: [],
  };
}

/** 编号：E001、C001、V001、B001、M001。 */
export function nextId(w: World, kind: "E" | "C" | "V" | "B" | "M"): string {
  w.counters[kind] += 1;
  return `${kind}${String(w.counters[kind]).padStart(3, "0")}`;
}

export function aliveNpcs(w: World): NpcId[] {
  return NPC_IDS.filter((id) => w.npcs[id].alive && !w.npcs[id].fled);
}
/** 计入小镇指标的镇民：存活。逃亡者离镇，不在镇内，不计入。 */
export function townsfolk(w: World): NpcId[] {
  return aliveNpcs(w);
}

export function getSusp(w: World, obs: Actor, target: string): number {
  return w.suspicion[pairKey(obs, target)] ?? 0;
}
export function getTrust(w: World, from: Actor, to: Actor): number {
  return w.trust[pairKey(from, to)] ?? 50;
}

export function bump(w: World, key: string, n = 1): void {
  w.metrics[key] = (w.metrics[key] ?? 0) + n;
}

export interface Snapshot {
  world: string;
  rng: { seed: number; s: number; draws: number };
}
/** 快照：世界序列化 + 随机数状态。时段结束时调用。 */
export function snapshot(w: World, rng: Rng): Snapshot {
  return { world: JSON.stringify(w), rng: rng.state() };
}
export function restore(s: Snapshot, rng: Rng): World {
  rng.restore(s.rng);
  return JSON.parse(s.world) as World;
}
