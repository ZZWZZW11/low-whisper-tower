import type { Face, Place, Point, Save } from "../roam/world.ts";
export const parts = ["晨钟", "午钟", "暮钟"] as const;
export const stamp = (turn: number) =>
  `第 ${Math.floor(turn / 3) + 1} 日 · ${parts[turn % 3]}`;
export type Npc = "liu" | "bai" | "he";
export type Mode = "echo" | "first-morning";
export type SceneTarget = Target | "qi";
export type SceneAnchor = Point & { id: SceneTarget; place: Place };
export type MorningChoice = "notice" | "watch" | "listen" | "join";
export type VisitPlace = "watch" | "inn" | "herbs";
export type Lead = { id: string; target: SceneTarget; label: string; cost: number };
export type Morning = {
  phase: "choose" | "square" | "noon" | "visit" | "assembly-door";
  places?: VisitPlace[];
  leads?: Lead[];
  actors: SceneAnchor[];
  options: { id: MorningChoice; label: string; cost: number }[];
};
export type Target = Npc | "notice" | "ledger";
export const people = {
  liu: { name: "柳三娘", role: "半盏掌柜", sign: "酒筹" },
  bai: { name: "白芷", role: "白芷堂药师", sign: "药束" },
  he: { name: "贺铁", role: "巡查员", sign: "值簿" },
} as const;
export const isNpc = (id: unknown): id is Npc =>
  typeof id === "string" && Object.hasOwn(people, id);
export type Anchor = Point & { id: Target; place: Place };
// Public scene blocking, shared with the rule service. No memories or unrevealed dialogue here.
export function anchors(turn: number, place: Place): Anchor[] {
  const phase = turn % 3;
  const all: Anchor[] = [
    { id: "notice", place: "town", x: 36, y: 18 },
    { id: "ledger", place: "watch", x: 8, y: 8 },
    { id: "liu", place: "inn", x: 7, y: 8 },
    phase === 2
      ? { id: "bai", place: "inn", x: 10, y: 8 }
      : { id: "bai", place: "herbs", x: 14, y: 8 },
    phase === 1
      ? { id: "he", place: "town", x: 48, y: 19 }
      : { id: "he", place: "watch", x: 10, y: 8 },
  ];
  return all.filter((a) => a.place === place);
}
export const distance = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export function nearby(turn: number, pose: Save) {
  return anchors(turn, pose.place)
    .filter((a) => distance(a, pose) <= 2)
    .sort((a, b) => distance(a, pose) - distance(b, pose));
}
export const inSquare = (p: Point & { place: Place }) =>
  p.place === "town" && p.x >= 34 && p.x <= 55 && p.y >= 15 && p.y <= 28;
export type Note = {
  id: string;
  kind: "seen" | "said" | "guess";
  text: string;
  who: string;
  place: Place;
  turn: number;
};
export type Pair = { original: Note; heard?: Note };
export type Action =
  | { kind: "visit"; place: VisitPlace }
  | { kind: "lead"; id: string }
  | { kind: "chooseSquare" }
  | { kind: "morning"; choice: MorningChoice }
  | { kind: "notice" | "inspect" | "search" | "end" | "hear" }
  | { kind: "guess"; text: string }
  | { kind: "talk"; npc: Npc; text: string; backup?: boolean };
export type Command = { id: string; revision: number; action: Action };
export type Result = {
  mode: "rule" | "model" | "fallback";
  text: string;
  committed: boolean;
};
export type View = {
  mode: Mode;
  ruleVersion: string;
  morning?: Morning;
  revision: number;
  turn: number;
  ap: number;
  residue: number;
  danger: number;
  paid: Npc[];
  notes: Note[];
  pair: Pair | null;
  canHear: boolean;
};
export type Envelope = { view: View; pose: Save; result?: Result };
export type WalkPacket = { start: Save; steps: Face[] };
export const talkCost = (v: View, n: Npc) => (v.paid.includes(n) ? 0 : 1);
