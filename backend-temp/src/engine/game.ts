// 时段引擎（规则书 第 1 块、15 块）。四步：① 开段选址 ② 行动与记录 ③ 传播与状态更新 ④ 特殊事件与收尾。
// Game 是后端对外的唯一入口：前端、自动玩家、测试都只调用它的方法。
import { createRuntime } from "../../agent/index.ts";
import type { AgentRuntime } from "../../agent/index.ts";
import type { Ctx } from "../core/ctx.ts";
import type { Config } from "../core/config.ts";
import { loadConfig } from "../core/config.ts";
import { addClue } from "../core/log.ts";
import { Rng } from "../core/rng.ts";
import { createWorld, snapshot } from "../core/state.ts";
import type { Snapshot } from "../core/state.ts";
import type { LocId, NpcId, Slot, World } from "../core/types.ts";
import { NPC_IDS, SLOT_ORDER } from "../core/types.ts";
import { seedMemories } from "../rules/memory.ts";
import { dailyDecay } from "../rules/suspicion.ts";
import { psycheDecay } from "../rules/psyche.ts";
import { checkEnding } from "../rules/ending.ts";
import { addDanger, slotEndDanger } from "../rules/town.ts";
import * as act from "./actions.ts";
import { closeAssembly, isAssemblyDay, openAssembly, planAssembly } from "./assembly.ts";
import { eavesdrop, join, prepareScene } from "./overhear.ts";
import { castEcho, fireEcho, leaveBoardMessage, readBoard } from "./board.ts";
import { rollRandomEvent } from "./events.ts";
import { checkExposure, corrupt, corruptedSpeak, corruptedTipoff, falseWitness } from "./corrupt.ts";
import type { Method } from "./corrupt.ts";
import { assignDistances } from "./scene.ts";
import { flee, learnConfession, f03, lynch, nightAttacks, riot, sever } from "./night.ts";
import { planBehaviors, resolveBehaviors } from "./npc.ts";
import { f03Approach, locIsOpen, moveAttendees, placeNpcs, playerChoices } from "./place.ts";
import { talk } from "./dialogue.ts";
import type { TalkInput } from "./dialogue.ts";

export interface StartOpts {
  seed?: number;
  root: string;
  /** 数值覆盖，点号路径，迭代时用。 */
  overrides?: Record<string, unknown>;
  /** true 用保底 agent；false 读 agent/config.json 并调用 real.ts。 */
  fakeAgent?: boolean;
}

export class Game {
  readonly ctx: Ctx;
  readonly rt: AgentRuntime;
  readonly snapshots: Snapshot[] = [];
  readonly log: string[] = [];

  constructor(cfg: Config, seed: number, rt: AgentRuntime) {
    const rng = new Rng(seed);
    this.ctx = { cfg, w: createWorld(cfg, seed), rng };
    this.rt = rt;
  }

  static async start(o: StartOpts): Promise<Game> {
    const cfg = loadConfig(`${o.root}/data`, o.overrides);
    const rt = createRuntime(o.root, o.fakeAgent ?? true);
    const g = new Game(cfg, o.seed ?? 1, rt);
    seedMemories(g.ctx);
    g.ctx.w.pendingAnnouncements.push(cfg.content.announce["D1"] ?? "");
    await g.beginSlot();
    return g;
  }

  get w(): World { return this.ctx.w; }
  private say(s: string): void { this.log.push(`[D${this.w.day}${this.w.slot[0]}] ${s}`); }

  // ---------- ① 开段与选址 ----------
  /** 开段：晨钟结算、NPC 选址、计划行为。玩家随后选址。 */
  async beginSlot(): Promise<void> {
    const { w, cfg } = this.ctx;
    w.phase = "choose_location";
    w.player.ap = cfg.p.player.apPerSlot;
    w.player.listensThisSlot = 0;
    w.player.talksThisSlot = {};
    w.player.purchasedThisSlot = {};
    w.player.severUsedTonight = false;
    for (const id of NPC_IDS) w.npcs[id].retoldThisSlot = 0;
    if (w.slot === "morning") this.morningBell();
    if (w.slot === "evening" && cfg.world.assemblyDays.includes(w.day)) planAssembly(this.ctx);
    else if (w.slot === "evening") w.assemblyPlan = null;
    learnConfession(this.ctx);
    placeNpcs(this.ctx);
    if (isAssemblyDay(this.ctx)) moveAttendees(this.ctx);
    f03Approach(this.ctx);
    await planBehaviors(this.ctx, this.rt);
    const rnd = rollRandomEvent(this.ctx);
    if (rnd) this.say(`随机事件 ${rnd}`);
    readBoard(this.ctx);
    fireEcho(this.ctx);
    if (cfg.p.corruption.enabled) corruptedSpeak(this.ctx);
  }

  private morningBell(): void {
    const { w, cfg } = this.ctx;
    if (w.day > 1) {
      dailyDecay(this.ctx);
      psycheDecay(this.ctx);
      addDanger(this.ctx, cfg.p.danger.morning as number, "晨钟");
      w.player.echo = Math.min(cfg.p.player.echoMax, w.player.echo + (cfg.p.player.echoPerMorning as number));
    }
    if (w.day > 1 && w.flags["keyHidden"]) for (const id of NPC_IDS) if (w.npcs[id].alive) w.npcs[id].psyche.F = Math.min(100, w.npcs[id].psyche.F + (cfg.p.key.hidden.panicPerDay as number));
    for (const a of w.pendingAnnouncements.splice(0)) { if (a) w.announcements.push({ day: w.day, slot: w.slot, text: a }); }
    if (cfg.world.assemblyDays.includes(w.day)) w.announcements.push({ day: w.day, slot: w.slot, text: cfg.content.announce["assembly"] ?? "" });
    if (w.day >= 6) w.announcements.push({ day: w.day, slot: w.slot, text: cfg.content.announce["lastBell"] ?? "" });
    for (const t of w.tavernRumors.splice(0)) addClue(w, `酒馆传闻：${t.text}`, "某人说");
  }

  choices() { return playerChoices(this.ctx); }

  /** 选址。夜里 L2/L5 锁门：擅入，被在场者发现怀疑 +15。 */
  async chooseLocation(loc: LocId): Promise<{ ok: boolean; msg: string }> {
    const { w, cfg } = this.ctx;
    if (w.phase !== "choose_location") return { ok: false, msg: "本段已选过地点" };
    if (w.result) return { ok: false, msg: "游戏已结束" };
    if (!locIsOpen(this.ctx, loc)) return { ok: false, msg: "那里现在去不了" };
    w.player.location = loc;
    w.phase = "act";
    assignDistances(this.ctx);
    prepareScene(this.ctx);
    const l = cfg.locById[loc];
    if (l?.nightLocked && w.slot === "evening") {
      const watchers = NPC_IDS.filter((i) => w.npcs[i].alive && w.npcs[i].location === loc);
      for (const id of watchers) this.ctx.w.suspicion[`${id}>PLAYER`] = Math.min(100, (this.ctx.w.suspicion[`${id}>PLAYER`] ?? 15) + (cfg.p.exposure.intrusion as number));
      if (watchers.length) this.say(`擅入${loc}，被${watchers.length}人发现`);
    }
    w.playerAtAssembly = isAssemblyDay(this.ctx) && loc === cfg.world.assemblyLocation;
    this.say(`玩家前往 ${l?.name}`);
    const tip = cfg.p.corruption.enabled ? corruptedTipoff(this.ctx) : null;
    return { ok: true, msg: tip ? `你来到${l?.name}\n${tip}` : `你来到${l?.name}` };
  }

  // ---------- ② 玩家行动 ----------
  private guard(): { ok: boolean; msg: string } | null {
    if (this.w.result) return { ok: false, msg: "游戏已结束" };
    if (this.w.phase !== "act") return { ok: false, msg: "请先选地点" };
    return null;
  }
  handle(obj: string, how: "take" | "give_mayor" | "give_shao" | "hide") { return this.guard() ?? act.handleObject(this.ctx, obj, how); }
  eavesdrop(talkId: string) { return this.guard() ?? eavesdrop(this.ctx, talkId); }
  join(talkId: string, text: string, about?: string) { return this.guard() ?? join(this.ctx, talkId, text, about); }
  observe() { return this.guard() ?? act.observe(this.ctx); }
  search(obj: string) { return this.guard() ?? act.search(this.ctx, obj); }
  forge(target: NpcId, text: string) { return this.guard() ?? act.forge(this.ctx, target, text); }
  destroy(evId: string) { return this.guard() ?? act.destroyEvidence(this.ctx, evId); }
  listen(id: NpcId) { return this.guard() ?? act.listen(this.ctx, id); }
  async talk(t: TalkInput) { return this.guard() ?? (await talk(this.ctx, this.rt, t)); }
  sever(target: NpcId) { return this.guard() ?? sever(this.ctx, target); }
  /** 酒牌留话：as 为空是匿名，有值则借该 NPC 的口吻（借声）。 */
  board(subject: string, text: string, as?: NpcId) { return this.guard() ?? leaveBoardMessage(this.ctx, subject, text, as); }
  echo() { return this.guard() ?? castEcho(this.ctx); }
  corrupt(target: NpcId, method: Method) { return this.guard() ?? corrupt(this.ctx, target, method); }
  falseWitness(target: NpcId, pointsTo: NpcId, text: string) { return this.guard() ?? falseWitness(this.ctx, target, pointsTo, text); }
  /** 集会表态：NPC 投完后暂停，玩家表态，随后继续夜间与收尾。 */
  async vote(choice: "赞成" | "反对" | "弃权"): Promise<{ ok: boolean; msg: string; ended?: boolean }> {
    if (this.w.phase !== "assembly_vote" || !this.w.assembly?.pending) return { ok: false, msg: "现在没有待表态的议程" };
    const log = closeAssembly(this.ctx, choice);
    for (const l of log) this.say(l);
    const r = await this.finishSlot(true);
    return { ok: true, msg: log.join("；"), ended: r.ended };
  }

  // ---------- ③④ 结束本段 ----------
  async endSlot(): Promise<{ ended: boolean; log: string[]; awaitingVote?: boolean }> {
    const { w } = this.ctx;
    if (w.result) return { ended: true, log: [] };
    if (w.phase === "assembly_vote") return { ended: false, log: [], awaitingVote: true };
    resolveBehaviors(this.ctx);
    let hadAssembly = false;
    if (w.slot === "evening" && isAssemblyDay(this.ctx)) {
      hadAssembly = true;
      const r = openAssembly(this.ctx);
      for (const l of r.log) this.say(l);
      if (r.needPlayerVote && w.assembly?.pending) {
        if (w.playerAtAssembly) { w.phase = "assembly_vote"; return { ended: false, log: r.log, awaitingVote: true }; }
        for (const l of closeAssembly(this.ctx, null)) this.say(l);
      }
    }
    return await this.finishSlot(hadAssembly);
  }

  /** 集会之后：群体事件、夜袭、段末危险值、终局、推进到下一段。 */
  private async finishSlot(hadAssembly: boolean): Promise<{ ended: boolean; log: string[] }> {
    const { w, cfg } = this.ctx;
    const start = this.log.length;
    if (w.slot === "evening") this.nightEvents(hadAssembly);
    if (cfg.p.corruption.enabled) checkExposure(this.ctx);
    slotEndDanger(this.ctx);
    const last = w.day === cfg.world.days && w.slot === "evening";
    const res = checkEnding(this.ctx, last);
    this.snapshots.push(snapshot(w, this.ctx.rng));
    if (res) { this.say(`终局 ${res.ending}：${res.reason}`); return { ended: true, log: this.log.slice(start) }; }
    const i = SLOT_ORDER.indexOf(w.slot);
    if (i === SLOT_ORDER.length - 1) { w.day += 1; w.slot = "morning"; } else w.slot = SLOT_ORDER[i + 1] as Slot;
    w.stateVersion += 1;
    await this.beginSlot();
    return { ended: false, log: this.log.slice(start) };
  }

  /** 集会之后：群体事件（私刑、暴动、逃亡）→ F03 → 个人夜袭。 */
  private nightEvents(hadAssembly: boolean): void {
    const { w } = this.ctx;
    learnConfession(this.ctx);
    // 玩家被处置：处置先生效，但同夜的群体事件和夜袭照常结算（12.6），玩家已离场，不再算在场者
    if (w.pendingFail) w.player.location = null;
    const lynched = lynch(this.ctx, hadAssembly);
    if (!lynched) riot(this.ctx);
    flee(this.ctx);
    f03(this.ctx);
    nightAttacks(this.ctx);
  }
}
