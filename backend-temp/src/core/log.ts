// 事件日志：所有写入世界的事实都经过这里。事件、主张、证据、记忆各有编号。
import { nextId } from "./state.ts";
import type { Actor, Attribution, Claim, Evidence, GameEvent, LocId, Memory, Visibility, World } from "./types.ts";

export interface EventInput {
  kind: string;
  actor: Actor | "SYSTEM";
  target?: string;
  location?: LocId;
  text: string;
  visibility: Visibility;
  knownBy?: Actor[];
  attribution?: Attribution;
  data?: Record<string, unknown>;
}

export function addEvent(w: World, e: EventInput): GameEvent {
  w.tick += 1;
  const ev: GameEvent = {
    id: nextId(w, "E"), tick: w.tick, day: w.day, slot: w.slot,
    kind: e.kind, actor: e.actor, text: e.text, visibility: e.visibility,
    knownBy: [...new Set(e.knownBy ?? [])],
  };
  if (e.target !== undefined) ev.target = e.target;
  if (e.location !== undefined) ev.location = e.location;
  if (e.attribution !== undefined) ev.attribution = e.attribution;
  if (e.data !== undefined) ev.data = e.data;
  w.events.push(ev);
  w.stateVersion += 1;
  perceive(w, ev);
  return ev;
}

export function addClaim(w: World, c: Omit<Claim, "id">): Claim {
  const claim: Claim = { id: nextId(w, "C"), ...c };
  w.claims.push(claim);
  return claim;
}

export function addEvidence(w: World, e: Omit<Evidence, "id">): Evidence {
  const ev: Evidence = { id: nextId(w, "V"), ...e };
  w.evidence.push(ev);
  return ev;
}

const DEFAULT_IMPORTANCE: Record<Memory["kind"], number> = { seed: 5, heard: 4, saw: 6, told: 2, did: 5 };

export function addMemory(w: World, m: Omit<Memory, "id" | "day" | "slot" | "importance"> & { importance?: number }): Memory {
  const mem: Memory = { id: nextId(w, "M"), day: w.day, slot: w.slot, ...m, importance: m.importance ?? DEFAULT_IMPORTANCE[m.kind] };
  w.memories.push(mem);
  return mem;
}

// 哪些事件会变成「亲眼所见」，哪些是行动者自己做的。重要度是写入口径，不是平衡数值。
const SEEN_IMPORTANCE: Record<string, number> = { death: 10, verdict: 8, leave: 8, assembly_open: 4 };
const SELF_DONE = new Set(["investigate", "destroy"]);

/** 事件写入后，按知情人名单给每名在场 NPC 写一条记忆。玩家没有记忆库。 */
function perceive(w: World, ev: GameEvent): void {
  const loc = ev.location ?? "L1";
  const imp = SEEN_IMPORTANCE[ev.kind];
  if (imp !== undefined) {
    for (const a of ev.knownBy) {
      if (a === "PLAYER") continue;
      addMemory(w, { holder: a, kind: "saw", text: ev.text, speaker: ev.actor === "SYSTEM" ? a : ev.actor, location: loc, refId: ev.id, importance: imp });
    }
  } else if (SELF_DONE.has(ev.kind) && ev.actor !== "SYSTEM" && ev.actor !== "PLAYER") {
    addMemory(w, { holder: ev.actor, kind: "did", text: ev.text, speaker: ev.actor, location: loc, refId: ev.id });
  }
}

export function findEvent(w: World, id: string): GameEvent | undefined {
  return w.events.find((e) => e.id === id);
}
export function findEvidence(w: World, id: string): Evidence | undefined {
  return w.evidence.find((e) => e.id === id);
}
export function findClaim(w: World, id: string): Claim | undefined {
  return w.claims.find((c) => c.id === id);
}

/** 玩家线索簿：只记玩家有权知道的内容。 */
export function addClue(w: World, text: string, source: "我看到" | "某人说" | "我推测"): void {
  if (w.clueBook.some((c) => c.text === text)) return;
  w.clueBook.push({ id: `L${String(w.clueBook.length + 1).padStart(3, "0")}`, text, source, day: w.day, slot: w.slot });
}
