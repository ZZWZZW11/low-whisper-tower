import { inSquare } from "../src/echo/shared.ts";
import { fresh, advance, dirs, maps, type Save } from "../src/roam/world.ts";
import { destinations, visitData } from './leads.ts';
import type { VisitPlace } from '../src/echo/shared.ts';
import {
  anchors,
  nearby,
  people,
  type Mode,
  type Morning,
  type SceneAnchor,
  type Action,
  type Note,
  type Npc,
  type Pair,
  type Result,
  type View,
  type WalkPacket,
} from "../src/echo/shared.ts";
import {
  backupAnswer,
  parseAnswer,
  validTalk,
  type Context,
  type Provider,
  type Topic,
} from "./provider.ts";
export class RuleError extends Error {}
export type Game = {
  mode?: Mode;
  phase?: Morning["phase"];
  revision: number;
  turn: number;
  ap: number;
  residue: number;
  danger: number;
  pose: Save;
  paid: Npc[];
  notes: Note[];
  history: Record<Npc, { text: string; reply: string }[]>;
  pair: Pair | null;
  carrier: {
    source: string;
    topic: Topic;
    quoted: string;
    delivered?: string;
  } | null;
};
export const newGame = (mode: Mode = "echo"): Game => ({
  mode,
  ...(mode === "first-morning" ? { phase: "choose" as const } : {}),
  revision: 0,
  turn: 0,
  ap: 3,
  residue: 2,
  danger: 10,
  pose: fresh(),
  paid: [],
  notes: [],
  history: { liu: [], bai: [], he: [] },
  pair: null,
  carrier: null,
});
const closeTo = (s: Game, id: string) =>
  nearby(s.turn, s.pose).some((a) => a.id === id);
const canHear = (s: Game) =>
  !!(
    s.carrier?.delivered &&
    !s.pair?.heard &&
    s.pose.place === "herbs" &&
    closeTo(s, "bai")
  );
export function view(s: Game): View {
  return {
    mode: s.mode ?? "echo",
    ruleVersion: s.mode === "first-morning" ? "morning.1" : "echo.1",
    ...(s.mode === "first-morning" ? { morning: morningView(s) } : {}),
    revision: s.revision,
    turn: s.turn,
    ap: s.ap,
    residue: s.residue,
    danger: s.danger,
    paid: s.paid,
    notes: s.notes,
    pair: s.pair,
    canHear: canHear(s),
  };
}
const say = (
  text: string,
  mode: Result["mode"] = "rule",
  committed = true,
): Result => ({ text, mode, committed });
function spend(s: Game, cost: number) {
  if (s.ap < cost) throw new RuleError(`需要 ${cost} 行动。可先结束本段。`);
  s.ap -= cost;
}
function requireNear(s: Game, id: string) {
  if (!closeTo(s, id)) throw new RuleError("再走近一点；目标必须在你身边。");
}
const note = (
  s: Game,
  id: string,
  kind: Note["kind"],
  text: string,
  who: string,
): Note => ({ id, kind, text, who, place: s.pose.place, turn: s.turn });
function record(s: Game, n: Note) {
  if (!s.notes.some((it) => it.id === n.id)) s.notes.push(n);
}
export function move(s: Game, p: WalkPacket) {
  if (
    !p?.start ||
    p.start.place !== s.pose.place ||
    p.start.x !== s.pose.x ||
    p.start.y !== s.pose.y
  )
    throw new RuleError("位置已变化，请重新同步。");
  if (
    !Array.isArray(p.steps) ||
    p.steps.length > 96 ||
    p.steps.some((f) => !Object.hasOwn(dirs, f))
  )
    throw new RuleError("足迹无效。");
  if (s.mode === "first-morning" && s.phase !== "square" && s.phase !== "visit")
    throw new RuleError("当前不能走动。");
  let pose = s.pose;
  for (const f of p.steps) {
    const next = advance(pose, f);
    if (s.phase === 'visit' && next.place !== s.pose.place) throw new RuleError('本段已选地点，不能再去别处。');
    if (s.mode === "first-morning" && s.phase === 'square' && !inSquare(next))
      throw new RuleError("本段已选钟楼广场，不能前往别处。");
    if (next.place === pose.place && next.x === pose.x && next.y === pose.y)
      throw new RuleError("这条路走不通。");
    pose = next;
  }
  s.pose = pose;
}
export async function perform(
  s: Game,
  a: Action,
  model: Provider,
): Promise<Result> {
  if (!a || typeof a !== "object") throw new RuleError("无效动作。");
  if (s.mode === "first-morning") return morningAct(s, a);
  switch (a.kind) {
    case "notice":
    case "inspect": {
      requireNear(s, "notice");
      const full = a.kind === "inspect",
        id = full ? "duty" : "notice";
      const text = full
        ? "落款旁的小字列着戚守、阿朔的名字。交班原簿留在巡查所。"
        : "镇公所协查：钟楼钥匙遗失。知情者请往巡查所说明。";
      if (full && !s.notes.some((n) => n.id === id)) spend(s, 1);
      record(s, note(s, id, "said", text, "广场公告"));
      return say(text);
    }
    case "search": {
      requireNear(s, "ledger");
      const old = s.notes.find((n) => n.id === "ledger");
      if (old) return say(old.text);
      if (anchors(s.turn, "watch").some((a) => a.id === "he"))
        throw new RuleError("贺铁正在桌旁。午钟后他才出门巡街。");
      spend(s, 2);
      const text = "02:10–03:40 空白，戚守栏有涂改。";
      record(s, note(s, "ledger", "seen", text, "我 · 值班簿抄页"));
      return say(text);
    }
    case "guess": {
      if (typeof a.text !== "string" || !a.text.trim() || a.text.length > 600)
        throw new RuleError("推测请写在 600 字符以内。");
      record(s, note(s, `guess:${s.revision}`, "guess", a.text, "我的推测"));
      return say("已记在自己的那一栏，没有说给任何人。");
    }
    case "talk": {
      if (
        !validTalk(a.npc, a.text) ||
        (a.backup !== undefined && typeof a.backup !== "boolean")
      )
        throw new RuleError("请写下要说的话（最多 1200 字符）。");
      requireNear(s, a.npc);
      const cost = s.paid.includes(a.npc) ? 0 : 1;
      if (s.ap < cost)
        throw new RuleError("本段没有行动点了。已开口的人仍可免费追问。");
      const c: Context = {
        npc: a.npc,
        text: a.text,
        history: s.history[a.npc],
        heard:
          a.npc === "bai" && s.pair?.heard
            ? (s.carrier?.delivered ?? null)
            : null,
      };
      let ans;
      try {
        ans = a.backup ? backupAnswer(c) : parseAnswer(await model(c), a.text);
      } catch {
        return say(backupAnswer(c).reply, "fallback", false);
      }
      spend(s, cost);
      if (cost) s.paid.push(a.npc);
      s.history[a.npc].push({ text: a.text, reply: ans.reply });
      s.history[a.npc] = s.history[a.npc].slice(-12);
      // In this slice one topic is traceable. The immutable source is the whole utterance, never the model's summary.
      if (a.npc === "liu" && ans.topic !== "idle" && !s.carrier) {
        const original = note(
          s,
          `word:${s.revision}`,
          "said",
          a.text,
          "我 → 柳三娘",
        );
        s.pair = { original };
        s.carrier = {
          source: original.id,
          topic: ans.topic,
          quoted: ans.quote,
        };
        record(s, original);
      }
      return say(ans.reply, a.backup ? "fallback" : "model");
    }
    case "end": {
      // Crossing into dusk brings the two named participants to the same delivery stop. Never send this conversation to the client.
      s.turn++;
      s.ap = 3;
      s.paid = [];
      if (s.turn % 3 === 0) {
        s.residue = Math.min(5, s.residue + 1);
        s.danger = Math.max(0, s.danger - 2);
      }
      if (
        s.carrier &&
        !s.carrier.delivered &&
        anchors(s.turn, "inn").some((a) => a.id === "bai") &&
        anchors(s.turn, "inn").some((a) => a.id === "liu")
      ) {
        s.carrier.delivered =
          s.carrier.topic === "gap"
            ? "柳掌柜说，你觉得簿上空着的那阵子，怕是没人守。"
            : s.carrier.topic === "absence"
              ? "柳掌柜说，你认定那班守夜人离过岗。你真看见了？"
              : "柳掌柜说，你觉得那段空栏背后有人做了手脚。是这个意思么？";
      }
      return say("新的一段开始了。");
    }
    case "hear": {
      if (!canHear(s) || !s.pair || !s.carrier?.delivered)
        throw new RuleError("眼下没有当面听见的新说法。");
      const n = note(
        s,
        `heard:${s.carrier.source}`,
        "said",
        s.carrier.delivered,
        people.bai.name + "（自述听柳掌柜说）",
      );
      s.pair.heard = n;
      record(s, n);
      return say(n.text);
    }
    default:
      throw new RuleError("不支持的动作。");
  }
}

// Public opportunities only. Dialogue enters the visitor snapshot after a nearby, accepted action.
const morningActors: SceneAnchor[] = [
  { id: "notice", place: "town", x: 36, y: 18 },
  { id: "bai", place: "town", x: 43, y: 19 },
  { id: "qi", place: "town", x: 46, y: 19 },
];
const options = [
  { id: "notice", label: "细读公告", cost: 1 },
  { id: "watch", label: "旁观", cost: 0 },
  { id: "listen", label: "旁听", cost: 1 },
  { id: "join", label: "加入 · 追问巡夜", cost: 1 },
] as const;
function morningView(s: Game): Morning {
  const phase = s.phase!;
  if (phase === 'visit') {
    const { actors, leads } = visitData(s.pose.place as VisitPlace, s.turn, s.notes);
    return { phase, actors, leads, options: [] };
  }
  return {
    phase,
    ...(phase === 'noon' ? { places: destinations(s.turn) } : {}),
    actors: phase === "square" ? morningActors : [],
    options:
      phase === "square"
        ? options.map((o) => ({
            ...o,
            cost: s.notes.some((n) => n.id === `morning:${o.id}`) ? 0 : o.cost,
          }))
        : [],
  };
}
function morningAct(s: Game, a: Action): Result {
  if (s.phase === 'noon' && a.kind === 'visit' && destinations(s.turn).includes(a.place)) {
    const door = maps.town.doors.find(d => d.to === a.place)!;
    s.pose = { v: 1, place: a.place, ...door.land, face: door.face };
    s.phase = 'visit';
    return say('本段地点已确定。');
  }
  if (s.phase === 'visit') {
    if (a.kind === 'end') {
      s.turn++;
      s.ap = 3;
      s.phase = s.turn === 5 ? 'assembly-door' : 'noon';
      return say('这一段的见闻已记下。');
    }
    if (a.kind !== 'lead') throw new RuleError('请选择本段的现场行动。');
    const { available, actors } = visitData(s.pose.place as VisitPlace, s.turn, s.notes);
    const item = available.find(e => e.id === a.id);
    if (!item || !actors.some(p => p.id === item.target && Math.abs(p.x-s.pose.x)+Math.abs(p.y-s.pose.y)<=2)) throw new RuleError('请先走近可调查的目标。');
    const id = `lead:${item.id}`;
    if (!s.notes.some(n => n.id === id)) {
      spend(s, item.cost);
      record(s, note(s, id, item.kind, item.text, item.who));
    }
    return say(item.text);
  }
  if (a.kind === "chooseSquare" && s.phase === "choose") {
    s.phase = "square";
    return say("你走进了钟楼广场。");
  }
  if (s.phase !== "square")
    throw new RuleError(
      s.phase === "noon" ? "请先确认地点，再继续午钟后的调查。" : "当前阶段不能执行此行动，请确认本段地点。",
    );
  if (a.kind === "end") {
    s.phase = "noon";
    s.turn = 1;
    s.ap = 3;
    return say("午钟响了。晨间的见闻已存入手记。");
  }
  if (a.kind !== "morning") throw new RuleError("这不是首晨的现场行动。");
  const option = morningView(s).options.find((o) => o.id === a.choice);
  if (!option) throw new RuleError("没有这个行动。");
  const isNotice = a.choice === "notice";
  if (
    !morningActors.some(
      (t) =>
        (isNotice ? t.id === "notice" : t.id !== "notice") &&
        t.place === s.pose.place &&
        Math.abs(t.x - s.pose.x) + Math.abs(t.y - s.pose.y) <= 2,
    )
  )
    throw new RuleError("请先走近现场。");
  const id = `morning:${a.choice}`;
  const old = s.notes.filter((n) => n.id === id || n.id === id + ":reply");
  if (old.length)
    return say(old.map((n) => n.who + "：" + n.text).join("\n"), "rule", false);
  spend(s, option.cost);
  const add = (kind: Note["kind"], who: string, text: string, reply = false) =>
    record(s, note(s, reply ? id + ":reply" : id, kind, text, who));
  switch (a.choice) {
    case "notice":
      add(
        "seen",
        "我亲眼读到 · 镇公所告示",
        "钟楼停在三点十二分。钥匙未寻回，请当夜值守者前往巡查所核对班次。",
      );
      break;
    case "watch":
      add(
        "seen",
        "我亲眼看见",
        "白芷把一截卷边的封签递到戚守跟前。戚守把灯放下，朝公告栏看了一眼。",
      );
      break;
    case "listen":
      add(
        "said",
        "白芷 · 当面听见",
        "你说那晚巡过。那你见没见过我店门口的灯？",
      );
      add(
        "said",
        "戚守 · 同场回应",
        "我说的是巡过，不是整宿站在你门口。",
        true,
      );
      break;
    case "join":
      add("said", "零 · 我当面问", "你说的巡过，是哪一更？");
      add(
        "said",
        "戚守 · 当面答我",
        "二更换灯油时，我走过药铺。再往后的时辰，你得对着簿子问。",
        true,
      );
      break;
  }
  return say(
    s.notes
      .filter((n) => n.id === id || n.id === id + ":reply")
      .map((n) => n.who + "：" + n.text)
      .join("\n"),
  );
}
