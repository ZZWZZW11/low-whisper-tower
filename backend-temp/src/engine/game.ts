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
import { checkExposure, recruitmentBlock, grant, METHOD_NAMES, corruptedSpeak, corruptedTipoff, falseWitness } from "./corrupt.ts";
import type { Method } from "./corrupt.ts";
import { assignDistances } from "./scene.ts";
import { flee, learnConfession, f03, lynch, nightAttacks, riot, sever } from "./night.ts";
import { planBehaviors, resolveBehaviors } from "./npc.ts";
import { f03Approach, locIsOpen, moveAttendees, placeNpcs, playerChoices } from "./place.ts";
import { DIALOGUE_KINDS, talk } from "./dialogue.ts";
import { converse, settleVisits, proposeSpeech, commitSpeech, finishDeflection } from './conversation.ts';
import { morningMeetings, meetPlayer } from './social.ts';
import {assignDuties,commitField,fieldBeat} from './threads/fieldwork.ts';
import type { TalkInput } from "./dialogue.ts";
import { aboutError, evidenceError, firstError, locationError, npcIdError, oneOfError, textError } from "./input.ts";

const HANDLE_HOW = ["take", "give_mayor", "give_shao", "hide"] as const;
const VOTE_CHOICES = ["赞成", "反对", "弃权"] as const;
const BUSY_MSG = "上一个操作还在结算，请稍等";

export interface StartOpts {
  seed?: number;
  root: string;
  /** 数值覆盖，点号路径，迭代时用。 */
  overrides?: Record<string, unknown>;
  /** true 用保底 agent；false 读 agent/config.json 并调用 real.ts。 */
  fakeAgent?: boolean;
  /** 页面里输入的密钥，只放内存，优先于配置文件和环境变量。 */
  apiKey?: string;
}

export class Game {
  readonly ctx: Ctx;
  readonly rt: AgentRuntime;
  readonly snapshots: Snapshot[] = [];
  readonly log: string[] = [];
  /** 有一个会让出控制权的操作（对话、结束本段、表态）正在进行。期间其他操作一律拒绝，避免结算到一半被插入。 */
  private busy = false;

  constructor(cfg: Config, seed: number, rt: AgentRuntime) {
    const rng = new Rng(seed);
    this.ctx = { cfg, w: createWorld(cfg, seed), rng };
    this.rt = rt;
  }

  static async start(o: StartOpts): Promise<Game> {
    const cfg = loadConfig(`${o.root}/data`, o.overrides);
    const rt = createRuntime(o.root, o.fakeAgent ?? true, o.apiKey);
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
    morningMeetings(this.ctx);
    if (isAssemblyDay(this.ctx)) moveAttendees(this.ctx);
    f03Approach(this.ctx);
    assignDuties(this.ctx);
    await settleVisits(this.ctx,this.rt);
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
    if (w.result) return { ok: false, msg: "游戏已结束" };
    if (this.busy) return { ok: false, msg: BUSY_MSG };
    if (w.phase !== "choose_location") return { ok: false, msg: "本段已选过地点" };
    const bad = locationError(this.ctx, loc);
    if (bad) return { ok: false, msg: bad };
    if (!locIsOpen(this.ctx, loc)) return { ok: false, msg: "那里现在去不了" };
    w.player.location = loc;
    meetPlayer(this.ctx);
    w.phase = "act";
    assignDistances(this.ctx);
    if(loc==='L5' && w.slot!=='evening' && w.flags.escrowKey && w.npcs.N02.alive && !w.npcs.N02.fled && w.npcs.N02.psyche.F<cfg.p.psyche.flee){
      w.npcs.N02.location=loc; w.npcPlan.N02!.loc=loc; w.npcDist.N02=1;
    }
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
    if (this.busy) return { ok: false, msg: BUSY_MSG };
    if (this.w.phase !== "act") return { ok: false, msg: "请先选地点" };
    return null;
  }
  handle(obj: string, how: "take" | "give_mayor" | "give_shao" | "hide") {
    return this.guard() ?? firstError(oneOfError(how, HANDLE_HOW, "没有这种处理方式")) ?? act.handleObject(this.ctx, obj, how);
  }
  eavesdrop(talkId: string) { return this.guard() ?? eavesdrop(this.ctx, talkId); }
  join(talkId: string, text: string, about?: string) {
    return this.guard() ?? firstError(textError(this.ctx, text), aboutError(about)) ?? join(this.ctx, talkId, text, about);
  }
  observe() { return this.guard() ?? act.observe(this.ctx); }
  canFileLedger() {
    const { w } = this;
    return w.phase === "act" && w.playerAtAssembly && !w.player.ledgerToAssembly &&
      w.evidence.some(e => e.clueId === "K04" && e.foundBy === "PLAYER" && !e.forged && !e.destroyed);
  }
  async fieldwork(id:string,step:number,words:string) {
    const blocked=this.guard()??textError(this.ctx,words);
    if(blocked)return typeof blocked==='string'?act.fail(blocked):blocked;
    const beat=fieldBeat(this.ctx,id,step);
    if(!beat)return act.fail('现场条件已变化，翻开手记重新核对。');
    const {t,b,actor}=beat;
    if(!actor){commitField(this.ctx,t,b,undefined,'');return act.done(b.label);}
    this.busy=true;
    try {
      const text=words.trim()||b.label;
      const speech=await proposeSpeech(this.ctx,this.rt,actor,text,{field:b.label});
      if(speech.recovery)return finishDeflection(this.ctx,actor,text,speech);
      commitSpeech(this.ctx,actor,text,speech);
      if(speech.agrees)commitField(this.ctx,t,b,actor,speech.say);
      return act.done(speech.say,{say:speech.say,agreed:speech.agrees});
    } finally {this.busy=false;}
  }
  fileLedger() {
    const blocked = this.guard();
    if (blocked) return blocked;
    if (!this.canFileLedger()) return act.fail('请在集会当晚到广场，提交尚未归档的真实账本页。');
    this.w.player.ledgerToAssembly = true;
    const msg = '书房账本页已交集会存查。';
    addClue(this.w, msg, '我看到');
    return act.done(msg);
  }
  search(obj: string) { return this.guard() ?? act.search(this.ctx, obj); }
  forge(target: NpcId, text: string) {
    return this.guard() ?? firstError(npcIdError(target), textError(this.ctx, text)) ?? act.forge(this.ctx, target, text);
  }
  destroy(evId: string) { return this.guard() ?? firstError(evidenceError(this.ctx, evId)) ?? act.destroyEvidence(this.ctx, evId); }
  listen(id: NpcId) { return this.guard() ?? firstError(npcIdError(id)) ?? act.listen(this.ctx, id); }
  async talk(t: TalkInput): Promise<act.ActResult> {
    const bad = this.guard() ?? firstError(
      npcIdError(t.target), oneOfError(t.kind, DIALOGUE_KINDS, "没有这种说法"), aboutError(t.about),
      textError(this.ctx, t.text), evidenceError(this.ctx, t.evidenceId),
    );
    if (bad) return bad;
    this.busy = true;
    try { return await talk(this.ctx, this.rt, t); } finally { this.busy = false; }
  }
  async conversation(id: NpcId, action: string, text: string, token: string): Promise<act.ActResult> {
    const blocked = this.guard() ?? firstError(npcIdError(id), textError(this.ctx,text));
    if (blocked) return blocked;
    this.busy = true;
    try { return await converse(this.ctx,this.rt,id,action,text,token); }
    finally { this.busy = false; }
  }
  sever(target: NpcId) { return this.guard() ?? firstError(npcIdError(target)) ?? sever(this.ctx, target); }
  /** 酒牌留话：as 为空是匿名，有值则借该 NPC 的口吻（借声）。 */
  board(subject: string, text: string, as?: NpcId) {
    return this.guard() ?? firstError(textError(this.ctx, text), as === undefined ? null : npcIdError(as)) ?? leaveBoardMessage(this.ctx, subject, text, as);
  }
  echo() { return this.guard() ?? castEcho(this.ctx); }
  async corrupt(target:NpcId,method:Method,words?:string) {
    const blocked=this.guard()??firstError(npcIdError(target),textError(this.ctx,words))??recruitmentBlock(this.ctx,target,method);
    if(blocked) return blocked;
    const text=words?.trim() || `我愿意付出${METHOD_NAMES[method]}。你肯和我合作吗？`;
    this.busy=true;
    try {
      const speech=await proposeSpeech(this.ctx,this.rt,target,text,{recruit:method});
      if(speech.recovery) return finishDeflection(this.ctx,target,text,speech);
      commitSpeech(this.ctx,target,text,speech);
      if(speech.social?.kind!=='recruit') return act.done(speech.say);
      act.spendAp(this.ctx,this.ctx.cfg.p.corruption.apCost);
      const result=grant(this.ctx,target,method);
      return act.done(`${speech.say}\n${result.msg}`,result.data);
    } finally {this.busy=false;}
  }
  falseWitness(target: NpcId, pointsTo: NpcId, text: string) {
    return this.guard() ?? firstError(npcIdError(target), npcIdError(pointsTo), textError(this.ctx, text)) ?? falseWitness(this.ctx, target, pointsTo, text);
  }
  /** 集会表态：NPC 投完后暂停，玩家表态，随后继续夜间与收尾。 */
  async vote(choice: "赞成" | "反对" | "弃权"): Promise<{ ok: boolean; msg: string; ended?: boolean }> {
    if (this.busy) return { ok: false, msg: BUSY_MSG };
    if (this.w.phase !== "assembly_vote" || !this.w.assembly?.pending) return { ok: false, msg: "现在没有待表态的议程" };
    const bad = oneOfError(choice, VOTE_CHOICES, "只能投赞成、反对或弃权");
    if (bad) return { ok: false, msg: bad };
    this.busy = true;
    try {
      const log = closeAssembly(this.ctx, choice);
      for (const l of log) this.say(l);
      const r = await this.finishSlot(true);
      return { ok: true, msg: log.join("；"), ended: r.ended };
    } finally { this.busy = false; }
  }

  // ---------- ③④ 结束本段 ----------
  async endSlot(): Promise<{ ok?: boolean; msg?: string; ended: boolean; log: string[]; awaitingVote?: boolean }> {
    const { w } = this.ctx;
    if (w.result) return { ok: false, msg: "游戏已结束", ended: true, log: [] };
    if (this.busy) return { ok: false, msg: BUSY_MSG, ended: false, log: [] };
    if (w.phase === "assembly_vote") return { ended: false, log: [], awaitingVote: true };
    // 没选地点就结束本段：玩家位置还是上一段的旧值，结算会把玩家当成还在那里。
    if (w.phase !== "act") return { ok: false, msg: "请先选地点", ended: false, log: [] };
    this.busy = true;
    try { return await this.settleSlot(); } finally { this.busy = false; }
  }

  private async settleSlot(): Promise<{ ended: boolean; log: string[]; awaitingVote?: boolean }> {
    const { w } = this.ctx;
    await settleVisits(this.ctx,this.rt,true);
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
