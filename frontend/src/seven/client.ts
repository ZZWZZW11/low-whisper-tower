import { passHeaders, setPass } from './session.ts';
import { collectEnding } from './endingShelf.ts';
export type Loc = "L1" | "L2" | "L3" | "L4" | "L5" | "L6";
export const people = {
  N01: "沈砚庭",
  N02: "贺铁",
  N03: "白芷",
  N04: "戚守",
  N05: "柳三娘",
  N06: "阿朔",
} as const;
export type Resident = keyof typeof people;
export interface View {
  textLimit?: number;
  fieldwork?: {id:string;title:string;step:number;total:number;label?:string;actor?:string;site?:string;blocked?:string;history:string[]}[];
  version: number;
  phase: "choose_location" | "act" | "assembly_vote" | "ended";
  time: {
    day: number;
    slot: "morning" | "afternoon" | "evening";
    slotName: string;
  };
  player: {
    location: Loc | null;
    locationName: string;
    ap: number;
    echo: number;
    danger: number;
    alive: boolean;
  };
  choices: { loc: Loc; name: string; open: boolean; reason?: string }[];
  here: {
    id: Resident;
    name: string;
    title: string;
    distance: number;
    bondLevel: number;
    conversation?: { rounds:number; limit:number; offer?:string; question?:string };
    bubble: { mood: string; detail: string; text: string };
  }[];
  scene: {
    id: string;
    a: string;
    b: string;
    distance: number;
    lines: string[] | null;
    caught: boolean;
    joined: boolean;
  }[];
  announcements: { day: number; slot: string; text: string }[];
  clueBook: {
    id: string;
    day: number;
    slot: string;
    source: string;
    text: string;
  }[];
  evidence: {
    id: string;
    kind: string;
    text: string;
    pointsTo: string;
    forged: boolean;
  }[];
  actions: string[];
  assembly: {
    today: boolean;
    atAssembly: boolean;
    awaitingVote: boolean;
    accused?: string;
    accuser?: string;
  } | null;
  result: {
    outcome: string;
    ending: string;
    endingName: string;
    reason: string;
    victoryCountMet: boolean;
    chain: string[];
    lies: string[];
    casualties: string[];
  } | null;
}
export function choosingForAssembly(v: View) {
  return v.phase === 'choose_location' && v.assembly?.today === true && v.time.slot === 'evening';
}

export function locationConfirmation(v: View, choice: View['choices'][number]) {
  if (!choosingForAssembly(v) || choice.loc === 'L1') return choice.reason;
  return [choice.reason, `留在${choice.name}会错过今晚钟楼广场的集会，不能参加表态。仍要留在这里吗？`]
    .filter(Boolean).join('\n');
}

export type Op =
  | 'fieldwork'
  | "choose"
  | "observe"
  | "file_ledger"
  | "search"
  | "talk"
  | "conversation"
  | "listen"
  | "eavesdrop"
  | "join"
  | "handle"
  | "forge"
  | "destroy"
  | "board"
  | "echo"
  | "corrupt"
  | "false_witness"
  | "sever"
  | "end"
  | "vote"
  | "new";
export type Fields = Record<string, string | boolean>;
export type Send = (op: Op, fields?: Fields, confirmation?: string) => void;
type Result = {
  ok?: boolean;
  msg?: string;
  data?: { say?: string; notes?: string[]; confirm?:string; source?:string; stance?:string; cost?:number };
};
function checkView(raw: View): View {
  if (
    !raw ||
    !["act", "choose_location", "assembly_vote", "ended"].includes(raw.phase) ||
    !raw.player ||
    !raw.time ||
    !Array.isArray(raw.choices) ||
    !Array.isArray(raw.here) ||
    !Array.isArray(raw.scene) ||
    !Array.isArray(raw.actions) ||
    !Array.isArray(raw.clueBook) ||
    !Array.isArray(raw.evidence) ||
    !Array.isArray(raw.announcements)
  )
    throw new Error("无法读取这一局的状态。");
  if (raw.phase === 'ended' && raw.result?.ending) collectEnding(raw.result.ending);
  return raw;
}
async function request(path: string, init?: RequestInit) {
  const response = await fetch("/seven-api/" + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(90000),
    ...init,
    headers: { ...init?.headers, ...passHeaders() },
  });
  if (response.status === 401) { setPass(''); window.dispatchEvent(new Event('seven-pass-expired')); }
  if (!response.ok) throw new Error("暂时连不上钟楼。");
  return response.json();
}
export async function readView() {
  return checkView(await request("view"));
}
export async function submit(op: Op, fields: Fields, rid: string) {
  const data = await request(op, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ...fields, rid }),
  });
  return { view: checkView(data.view), result: data.result as Result };
}
export function playerMessage(op: Op, r: Result) {
  if (r.ok === false) return (r.msg || "这次行动没能完成。").split("\n")[0];
  const status=r.data?.stance ? `【${r.data.stance}】${typeof r.data.cost === 'number' ? (r.data.cost ? `消耗 ${r.data.cost} 行动` : '未扣行动') : ''}\n` : '';
  if (op === 'conversation') return status+(r.data?.say??r.msg??'');
  if (op === "talk")
    return status+[
      r.data?.say,
      ...(r.data?.notes || []).filter(note=>note.startsWith('买到一条消息：') || note==='未付价码，交易未完成。' || note==='没有可交易的新消息。'),
    ]
      .filter(Boolean)
      .join("\n");
  if (op === "choose") return "已抵达。走近人或物件，按 E 查看。";
  if (op === "vote")
    return (
      r.msg?.match(
        /^裁决：(处死|驱逐|无罪|驳回)（赞成 [\d./]+，[\d]+%）$/,
      )?.[0] ?? "你的表态已记下。"
    );
  if (op === "end") return "钟声落下了。";
  if (op === "new") return "新的一局开始了。";
  if (op === "join") return "你加入了谈话。";
  if (op === "false_witness") return "对方答应作证。翻开证物袋查看。";
  if (op === "echo") return "你的话留在了风里。";
  return r.msg?.split("\n  →")[0] || "行动已记下。";
}
export const noteText = (text: string) =>
  text.replace(/(他最怀疑的是[^（）\n]+)（\d+）/g, "$1");
