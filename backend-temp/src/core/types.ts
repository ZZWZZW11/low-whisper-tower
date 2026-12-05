// 全局类型。规则层的所有状态都在这里定义，其他文件只引用。
// 只用可擦除的 TypeScript 语法（interface、type、泛型），不用 enum。

export type NpcId = "N01" | "N02" | "N03" | "N04" | "N05" | "N06";
export type Actor = NpcId | "PLAYER";
export type LocId = "L1" | "L2" | "L3" | "L4" | "L5" | "L6";
export type Slot = "morning" | "afternoon" | "evening";
export type Visibility = "public" | "present" | "private";
export type Mood = "惧" | "愧" | "贪" | "躁" | "疑" | "静";

export interface Psyche {
  F: number; // 恐惧
  D: number; // 欲望
  G: number; // 愧疚
  P: number; // 压力
}

export interface NpcState {
  social?: SocialCommitment[];
  id: NpcId;
  alive: boolean;
  fled: boolean; // 逃亡离镇，仍算存活
  detained: boolean; // 羁押中
  location: LocId | null;
  psyche: Psyche;
  psycheStart: Psyche;
  corruption: 0 | 1 | 2;
  corruptionMethods: string[];
  /** 玩家为其付出价值的次数记录。 */
  bondGiven: number;
  todos: Todo[];
  /** 本段已转述的主张数，每段重置。 */
  retoldThisSlot: number;
}

export type SocialKind = 'confidence'|'expose'|'meet'|'verify'|'ledger'|'introduce'|'testify'|'withhold'|'confront'|'truce'|'withdraw'|'trade'|'recruit';
export interface SocialCommitment {
  kind: SocialKind;
  target: Actor;
  day: number;
  slot: Slot;
  words: string;
  status: 'pending'|'kept'|'broken'|'withdrawn'|'missed';
}

export interface Todo {
  id: string;
  kind: "promise" | "help" | "verify" | "avoid";
  text: string;
  dueDay: number;
  from: Actor;
  target?: string;
  /** 约定地点与时段：当段选址时优先校验。 */
  loc?: LocId;
  slot?: Slot;
  done?: boolean;
}

/** 一条事件，所有写入世界的事实都通过它。 */
export interface GameEvent {
  id: string; // E001…
  tick: number;
  day: number;
  slot: Slot;
  kind: string;
  actor: Actor | "SYSTEM";
  target?: string;
  location?: LocId;
  text: string;
  visibility: Visibility;
  /** 知情者：目击或事后得知。 */
  knownBy: Actor[];
  /** 死亡或离场归因，供终局结算。 */
  attribution?: Attribution;
  data?: Record<string, unknown>;
}

export interface Attribution {
  source: "镇民" | "玩家" | "集体" | "集会" | "意外";
  actionId: string;
  actor: Actor | "SYSTEM";
  victim: NpcId;
  location: LocId;
  result: string;
}

export type ClaimKind = "accuse" | "clarify" | "alibi" | "info" | "ask";

export interface Claim {
  id: string; // C001…
  kind: ClaimKind;
  /** 指控或澄清的对象，也可是物件、地点编号。 */
  subject: string;
  /** 关联证据编号。 */
  evidenceId?: string;
  text: string;
  eventId?: string;
  accused?: Actor | string;
  origin: Actor | "ANON"; // 原始来源
  speaker: Actor;
  hearers: Actor[];
  day: number;
  slot: Slot;
  location: LocId;
  parentId?: string; // 变形后指向原主张
  hops: number;
  /** 有效期截止的日号。 */
  expiresDay: number;
  /** 说话人是否在说谎，仅回放可见。 */
  isLie: boolean;
  /** 变形后的强度系数：恐惧夸大 >1，愧疚弱化 <1。 */
  intensity: number;
  /** 话题与命题：同一话题、同一对象、命题不同即互相矛盾。如 key_night / patrolled。 */
  topic?: string;
  prop?: string;
}

export type EvidenceKind = "physical" | "witness" | "hearsay";
export interface Evidence {
  id: string; // V001…
  kind: EvidenceKind;
  text: string;
  pointsTo: Actor | string;
  eventId?: string;
  origin: Actor | "ANON";
  foundBy: Actor; // 亲自获得者，用于 8.7 的信任系数 1.0
  day: number;
  slot: Slot;
  location: LocId;
  knownBy: Actor[];
  forged: boolean;
  destroyed: boolean;
  /** true 表示这条证据为 pointsTo 开脱（不在场证明、作证），辩护分读取它。 */
  exculpates?: boolean;
  /** 线索配置编号，防止同一处线索重复生成。 */
  clueId?: string;
  /** 话题，以及它能推翻的命题，如 key_night 推翻 patrolled。 */
  topic?: string;
  refutes?: string[];
  /** 覆盖按种类取的强度，如腐化者作伪证 15。 */
  strength?: number;
}

export interface Belief {
  id: string; // B001…
  holder: NpcId;
  about: string; // 主张编号或主题
  stance: "信" | "疑" | "否";
  degree: number; // 0–1
  basis: string[];
}

export interface Memory {
  id: string;
  holder: NpcId;
  kind: "seed" | "heard" | "saw" | "told" | "did";
  text: string; // 原话或事实
  speaker: Actor | "ANON";
  day: number;
  slot: Slot;
  location: LocId;
  /** 听者自己的推断，与原话分开存。 */
  inference?: string;
  claimId?: string;
  /** Stable billing reference for a previously delivered dialogue disclosure. */
  dialogueKey?: string;
  /** 关联的事件或证据编号，检索时用来匹配话题。 */
  refId?: string;
  /** 重要度 1–10，写入时由规则层按种类定，检索时参与排序。 */
  importance: number;
}

export interface PlayerState {
  location: LocId | null;
  ap: number;
  echo: number;
  danger: number;
  alive: boolean;
  /** 能力冷却：键是能力名，值是到期的 tick。 */
  cooldown: Record<string, number>;
  severUsedTonight: boolean;
  listensThisSlot: number;
  /** Latest suspicion actually heard from each resident; player knowledge, never evidence. */
  heardDoubts?: Partial<Record<NpcId, Actor>>;
  talksThisSlot: Record<string, number>;
  /** E02 用：每个 NPC 的成交次数，同一时段最多 1。 */
  purchases: Record<string, number>;
  purchasedThisSlot: Record<string, boolean>;
  lies: { claimId: string; text: string }[];
  ledgerToAssembly: boolean;
  /** 加入谈话的剩余轮数。 */
  joinRounds: number;
  /** 玩家最近一次说出的指控类主张，回声用。 */
  lastClaimId: string | null;
  /** 已发生回声、等待下一段触发。 */
  echoPending: string | null;
}

export interface AssemblyState {
  day: number;
  announced: boolean;
  agenda: string[];
  accusations: { accuser: Actor; accused: Actor; evidenceIds: string[] }[];
  attendees: Actor[];
  absent: Actor[];
  results: AssemblyVerdict[];
  /** 已算好 NPC 票、等玩家表态的议程。 */
  pending?: PendingVote;
}

export type EndingId = "E01" | "E02" | "E03" | "E04" | "E05" | "E06" | "E07" | "E08" | "E09";

export interface GameResult {
  outcome: "胜利" | "失败";
  ending: EndingId;
  reason: string;
  victoryCountMet: boolean;
  day: number;
  slot: Slot;
}

export interface World {
  fieldwork?: Record<string, Array<{day:number;slot:Slot;loc:LocId;actor:Actor;text:string;result:string}>>;
  seed: number;
  day: number; // 1–7
  slot: Slot;
  tick: number;
  stateVersion: number;
  npcs: Record<NpcId, NpcState>;
  player: PlayerState;
  /** 怀疑度：观察者→对象，键 "N02>N04"。 */
  suspicion: Record<string, number>;
  /** 信任：键 "N02>PLAYER"。 */
  trust: Record<string, number>;
  /** 已公开指认过的关系，用于 S 的权重 2。 */
  accusedPairs: Record<string, boolean>;
  events: GameEvent[];
  claims: Claim[];
  evidence: Evidence[];
  beliefs: Belief[];
  memories: Memory[];
  assembly: AssemblyState | null;
  /** 钥匙所在：暗格、玩家、NPC，或集会上交出。 */
  keyHolder: Actor | "O08" | "gone";
  /** 备忘：已读取过的公告。 */
  announcements: { day: number; slot: Slot; text: string }[];
  /** 玩家可见的线索簿。 */
  clueBook: { id: string; text: string; source: "我看到" | "某人说" | "我推测"; day: number; slot: Slot }[];
  /** 结局。 */
  result: GameResult | null;
  /** 钟是否修好。 */
  clockFixed: boolean;
  /** 夜间每个 NPC 已执行的行动，防止重复。 */
  nightDone: Record<string, boolean>;
  /** 本段内已处理过的请求，用于幂等。 */
  requestLog: Record<string, unknown>;
  /** 每地点本段已用交互次数，对应调用预算。 */
  budgetUsed: Record<string, number>;
  /** 序号计数器。 */
  counters: { E: number; C: number; V: number; B: number; M: number; T: number };
  /** 怀疑初值，每日回落不低于它。 */
  suspInit: Record<string, number>;
  /** 同一原始来源对同一观察者每日只计一次：键 观察者|对象|来源|日，值为已计入的最大增量。 */
  suspSources: Record<string, number>;
  /** 危险值变化记录，供迭代复盘。 */
  dangerLog: { day: number; slot: Slot; delta: number; why: string; after: number }[];
  /** 下一次晨钟公布的内容。 */
  pendingAnnouncements: string[];
  /** 下一段起在酒馆可听到的传闻。 */
  tavernRumors: { text: string; day: number; slot: Slot; eventId?: string }[];
  /** 现场痕迹：玩家到场才发现。 */
  traces: { id: string; location: LocId; text: string; evidenceId?: string; day: number; slot: Slot; found: boolean }[];
  /** 地点封闭到哪一天（含）。 */
  closedUntil: Partial<Record<LocId, number>>;
  /** 流程阶段。 */
  phase: "choose_location" | "act" | "assembly_vote" | "ended";
  /** 玩家与各 NPC 的距离（格），选址时随机，走近可改。 */
  npcDist: Partial<Record<NpcId, number>>;
  /** 本段 NPC 去处的原因，供回放。 */
  npcPlan: Partial<Record<NpcId, PlanItem>>;
  scene: SceneTalk[];
  board: BoardMessage[];
  /** 场景线索状态：present 在场未被发现，found 已被找到，destroyed 被销毁。 */
  clueState: Record<string, "present" | "found" | "destroyed">;
  /** 本段已决定出席集会的人。 */
  assemblyPlan: { day: number; attending: NpcId[]; absent: NpcId[]; host: NpcId | null } | null;
  /** 等待玩家投票的议程。 */
  voteQueue: { accused: Actor; accuser: Actor; evidenceIds: string[] }[];
  /** 玩家出席了本场集会。 */
  playerAtAssembly: boolean;
  /** 已采纳的模型输出，供回放。 */
  adopted: { tick: number; kind: string; npc?: NpcId; output: unknown }[];
  /** 迭代用统计。 */
  metrics: Record<string, number>;
  /** 剧情标记，如 f03Done、keyHandedTo。 */
  flags: Record<string, string | number | boolean>;
  /** NPC 推断出的矛盾：同一人前后不一、不同人说法冲突、说法与证据冲突。 */
  contradictions: Contradiction[];
  /** 玩家处置生效（集会定罪或夜间被杀）时写入，由终局检查读取。 */
  pendingFail: { ending: EndingId; reason: string } | null;
  /** 本日是否已发生随机事件。 */
  randomEventDay: number;
}

export const SLOT_ORDER: readonly Slot[] = ["morning", "afternoon", "evening"];
export const NPC_IDS: readonly NpcId[] = ["N01", "N02", "N03", "N04", "N05", "N06"];

export function pairKey(from: string, to: string): string {
  return `${from}>${to}`;
}
export function slotIndex(day: number, slot: Slot): number {
  return (day - 1) * 3 + SLOT_ORDER.indexOf(slot);
}

export interface AssemblyVerdict {
  kind: "处死" | "驱逐" | "无罪" | "羁押" | "驳回";
  accused: Actor;
  accuser: Actor;
  yes: number;
  total: number;
  ratio: number;
  votes: Record<string, "赞成" | "反对" | "弃权">;
  /** 每人的投票分明细，回放用。 */
  scores: Record<string, number>;
}

export interface PendingVote {
  accused: Actor;
  accuser: Actor;
  evidenceIds: string[];
  /** NPC 已投的票与权重，等玩家最后投。 */
  votes: Record<string, "赞成" | "反对" | "弃权">;
  scores: Record<string, number>;
  yesWeight: number;
  totalWeight: number;
}

/** NPC 本段的计划：去哪里、做什么、为什么。回放可读，玩家端不可见。 */
export interface PlanItem {
  loc: LocId;
  behavior: string; // STAY / B01 / B02 / B03 / B05 / B06
  target?: string;
  claimId?: string;
  reason: string;
  source: "model" | "fallback" | "rule";
}

/** 玩家所在地点本段发生的 NPC 之间的交谈。 */
export interface SceneTalk {
  id: string;
  a: NpcId;
  b: NpcId;
  behavior: string;
  claimId?: string;
  lines: string[];
  eavesdropped: boolean;
  joined: boolean;
  caught: boolean;
}

/** 留言酒牌上的一条留话。匿名可信度 ×0.6；借声以某 NPC 的口吻，可信度 ×1.1，被借声者读到时被识破。 */
export interface BoardMessage {
  id: string;
  claimId: string;
  day: number;
  slot: Slot;
  readBy: NpcId[];
  subject: string;
  text: string;
  borrowed?: NpcId;
  exposed: boolean;
}

export interface Contradiction {
  id: string; // K001…
  holder: NpcId;
  kind: "same_speaker" | "cross_speaker" | "claim_vs_evidence";
  /** 两个相互冲突的对象：主张编号，或证据编号。 */
  a: string;
  b: string;
  speakerA: Actor | "ANON";
  speakerB: Actor | "ANON" | null;
  subject: string;
  day: number;
  slot: Slot;
  /** 已追问过，不再重复。 */
  asked: boolean;
}
