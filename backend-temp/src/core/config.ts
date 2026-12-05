// 读取 data/ 下的配置。所有数值来自 params.json，改数值不改代码。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LocId, NpcId, Psyche, Slot } from "./types.ts";

export interface NpcCfg {
  id: NpcId;
  name: string;
  title: string;
  secret: { id: string; text: string; knownBy: NpcId[] };
  weakness: string;
  goal: string;
  stance: string;
  corruptible: boolean;
  psyche: Psyche;
  schedule: Record<Slot, LocId>;
  scheduleOverride?: Record<string, Partial<Record<Slot, LocId>>>;
  style: string;
  preferredBehavior: string[];
  firstSuspect: NpcId | "PLAYER" | null;
  investigateThreshold?: number;
}

export interface LocCfg {
  id: LocId;
  name: string;
  objects: string[];
  adjacent: LocId[];
  nightLocked?: boolean;
  closedMorning?: boolean;
  rules?: Record<string, unknown>;
}

export interface ClueCfg {
  id: string;
  loc: LocId;
  when: string;
  kind: "physical" | "witness" | "hearsay" | "info";
  text: string;
  pointsTo: string;
  needAbsent?: NpcId;
  topic?: string;
  refutes?: string[];
  reaction?: Record<string, Partial<Psyche>>;
}

export interface TradeCfg {
  id: string;
  kind: "physical" | "witness" | "hearsay";
  text: string;
  claimKind: "accuse" | "alibi";
  subject: string;
  alsoPoints?: string;
  topic?: string;
  prop?: string;
  refutes?: string[];
}

// params.json 的形状较大，用宽松类型，取值处自己断言。
export type Params = Record<string, any>;

export interface Config {
  p: Params;
  npcs: NpcCfg[];
  npcById: Record<string, NpcCfg>;
  world: { locations: LocCfg[]; objects: any[]; days: number; assemblyDays: number[]; assemblyLocation: LocId };
  locById: Record<string, LocCfg>;
  trustInit: { from: NpcId; to: NpcId; value: number }[];
  suspInit: { from: NpcId; to: NpcId; value: number }[];
  defaultTrust: number;
  defaultSusp: number;
  defaultSuspPlayer: number;
  initialBeliefs: Record<string, string>;
  content: {
    kin: Record<string, NpcId[]>;
    /** keys：台词里至少要出现其一，否则说明没把掩饰的话说出来。 */
    cover: Record<string, { text: string; topic: string; prop: string; keys: string[] }>;
    /** 不接话时每个人说的话（完整一句，说清楚是不想说）。 */
    evade: Record<string, string>;
    /** 没有可说的信息时每个人说的话（完整一句，说清楚是不知道）。 */
    unknown: Record<string, string>;
    /** 示好、安抚、承诺、求助、撒谎这类不是在问信息的话，对方的回应。 */
    replies: Record<string, string>;
    clues: ClueCfg[];
    trade: TradeCfg[];
    /** text 是写进证据的第三人称记录；say 是本人说出口的话（第一人称，完整）；keys 是「说出了秘密」的标志词：交代时必须出现，其余时候一律不许出现。 */
    secretClaims: Record<string, { kind: "witness"; text: string; pointsTo: string; say: string; keys: string[] }>;
    bubbles: Record<string, string[]>;
    secretBubbles: Record<string, string>;
    announce: Record<string, string>;
    background: string[];
  };
}

function readJson(dir: string, name: string): any {
  return JSON.parse(readFileSync(join(dir, name), "utf8"));
}

export function loadConfig(dataDir: string, overrides?: Record<string, unknown>): Config {
  const p: Params = readJson(dataDir, "params.json");
  if (overrides) applyOverrides(p, overrides);
  const npcFile = readJson(dataDir, "npcs.json");
  const world = readJson(dataDir, "world.json");
  const content = readJson(dataDir, "content.json");
  const npcs: NpcCfg[] = npcFile.npcs;
  const npcById: Record<string, NpcCfg> = {};
  for (const n of npcs) npcById[n.id] = n;
  const locById: Record<string, LocCfg> = {};
  for (const l of world.locations as LocCfg[]) locById[l.id] = l;
  const cfg: Config = {
    p, npcs, npcById, world, locById,
    trustInit: npcFile.trust,
    suspInit: npcFile.initialSuspicion,
    defaultTrust: npcFile.defaultTrust,
    defaultSusp: npcFile.defaultSuspicion,
    defaultSuspPlayer: npcFile.defaultSuspicionOfPlayer,
    initialBeliefs: npcFile.initialBeliefs ?? {},
    content,
  };
  validate(cfg);
  return cfg;
}

/** 点号路径覆盖，如 {"danger.perSlotDivisor": 20}，迭代时用，不改文件。 */
function applyOverrides(p: Params, o: Record<string, unknown>): void {
  for (const [path, v] of Object.entries(o)) {
    const keys = path.split(".");
    let cur: any = p;
    for (let i = 0; i < keys.length - 1; i++) {
      cur = cur[keys[i] as string];
      if (cur === undefined) throw new Error(`配置覆盖路径不存在: ${path}`);
    }
    cur[keys[keys.length - 1] as string] = v;
  }
}

/** 开局前校验编号引用，规则书 15 块要求。 */
function validate(c: Config): void {
  const ids = new Set(c.npcs.map((n) => n.id));
  for (const t of c.trustInit) if (!ids.has(t.from) || !ids.has(t.to)) throw new Error(`信任配置引用了不存在的角色: ${t.from}>${t.to}`);
  for (const s of c.suspInit) if (!ids.has(s.from) || !ids.has(s.to)) throw new Error(`怀疑配置引用了不存在的角色: ${s.from}>${s.to}`);
  for (const n of c.npcs) {
    for (const k of n.secret.knownBy) if (!ids.has(k)) throw new Error(`${n.id} 秘密知情人不存在: ${k}`);
    for (const s of ["morning", "afternoon", "evening"] as Slot[]) if (!c.locById[n.schedule[s]]) throw new Error(`${n.id} 日程地点不存在`);
  }
  for (const k of c.content.clues) if (!c.locById[k.loc]) throw new Error(`线索 ${k.id} 地点不存在`);
  if (c.p.assembly.voteOrder.some((v: string) => !ids.has(v as NpcId))) throw new Error("assembly.voteOrder 含不存在的角色");
}
