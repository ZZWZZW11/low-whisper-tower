// agent 接口：规则层与大模型之间的唯一边界。
// 规则：模型只在候选里选，不直接改世界；输出必须过 guard.ts 校验，超时或非法时用保底。
// 用户只需要实现 agent/real.ts 里的 callModel，并填写 agent/config.json。

import type { Actor, LocId, Mood, NpcId, Slot } from "../src/core/types.ts";

/** 一个候选行动，由规则层生成，模型只能从里面选 id。 */
export interface Candidate {
  /** 候选编号，形如 "B01:N04"；模型返回它。 */
  id: string;
  /** 行为库编号 B01–B07，或 STAY / GOTO。 */
  action: string;
  /** 目标：角色、地点或证据编号。 */
  target?: string;
  /** 给模型看的一句话说明。 */
  label: string;
  /** 规则层打的优先级，保底选择取最高。 */
  priority: number;
}

/** 给模型的上下文：只含该角色自己知道的东西，不含世界真值。 */
export interface NpcContext {
  /** Player/resident utterances heard in this conversation, never backstage memories. */
  sharedDialogue?: {turn:number; day:number; slot:Slot; player:string; resident:string}[];
  npc: { id: NpcId; name: string; title: string; style: string; goal: string; stance: string; weakness: string };
  time: { day: number; slot: Slot };
  location: LocId;
  /** 同地点可见的人。 */
  present: Actor[];
  psyche: { F: number; D: number; G: number; P: number };
  mood: Mood;
  /** 该角色自己的怀疑记录（>=30 的项）。 */
  suspicion: Record<string, number>;
  /** 从该角色自己的记忆库检索出的条目（重要度 + 新近度 + 话题相关度），按时间正序。 */
  memories: { id: string; kind: string; text: string; speaker: string; day: number; slot: Slot }[];
  /** 该角色持有的证据。 */
  evidence: { id: string; kind: string; text: string; pointsTo: string }[];
}

/**
 * speak 任务里规则层已经定好的回应方式，模型只负责措辞，不能改。
 *  reveal：这轮说出秘密（或重复已交代的）；cover：给掩饰说法（是谎话）；
 *  evade：不想搭理、拒绝回答；plain：普通回答。
 */
export type Stance = "reveal" | "cover" | "evade" | "plain";

export interface SpeakPlan {
  stance: Stance;
  /** 普通问答可依据公开资料自由措辞；say 是失败时的保底。 */
  publicAnswer?: boolean;
  /** 必须说出的内容，模型可以换口吻但不能漏掉意思。plain 时可能为空（没有可说的就如实说不清楚）。 */
  say: string;
  /** reveal、cover 时台词里至少要出现其中一个词，否则判为没说出来。 */
  mustInclude: string[];
  /** 除 reveal 外，台词里出现其中任何一个词都算泄露秘密。 */
  forbid: string[];
}

export interface ModelRequest {
  /** decide：选行动；speak：生成台词；bubble：生成心声。 */
  task: "decide" | "speak" | "bubble";
  ctx: NpcContext;
  candidates: Candidate[];
  /** speak 任务：玩家刚说的原话。 */
  playerSaid?: string;
  /** speak 任务：规则层已决定的意图（玩家这一句的类型），模型只负责措辞。 */
  intent?: string;
  /** speak 任务：规则层已定好的回应方式和必须说出的内容。 */
  reply?: SpeakPlan;
  /** 固定约束，随请求下发，便于换模型不改规则。 */
  limits: { maxSentences: number; maxCharsPerSentence: number; bubbleMin: number; bubbleMax: number };
  /** 请求编号，重复请求复用结果。 */
  requestId: string;
}

/** 模型应返回的 JSON（字符串形式给 guard 校验）。 */
export interface ModelOutput {
  /** 选中的候选 id。 */
  intent?: string;
  /** 目标，必须在候选里出现过。 */
  target?: string;
  /** 引用的证据或主张编号，必须是该角色已知的。 */
  cite?: string[];
  /** 台词，≤2 句，每句 ≤40 字。 */
  say?: string;
  /** 注意力：模型认为最该关注的线索编号。 */
  attention?: string;
}

export interface AgentConfig {
  provider: string;
  baseUrl: string;
  model: string;
  /** 环境变量名，不是密钥本身。设置了该环境变量时优先用它。 */
  apiKeyEnv: string;
  /** 本机密钥，可直接写在 agent/config.json 里。该文件已在 .gitignore，不会被提交。 */
  apiKey?: string;
  timeoutMs: number;
  maxRetries: number;
  temperature: number;
}

/** 规则层调用的统一入口。返回已校验的输出，或 null 表示用保底。 */
export type Agent = (req: ModelRequest) => Promise<ModelOutput | null>;

export interface AdoptedOutput {
  requestId: string;
  source: "model" | "fallback";
  reason?: string;
  output: ModelOutput;
}
