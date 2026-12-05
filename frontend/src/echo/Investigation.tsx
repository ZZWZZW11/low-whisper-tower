import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { WeatherClock } from "../roam/weather";
import WalkStage from "../roam/WalkStage";
import { LightDial } from "../roam/LightDial";
import { deflectionRotation } from '../roam/roamClock';
import { daylight, dayparts, type Daypart } from "../roam/daylight";
import { maps, names, type Save } from "../roam/world";
import {
  parts,
  stamp,
  people,
  isNpc,
  talkCost,
  inSquare,
  type SceneTarget,
  type Action,
  type Command,
  type Envelope,
  type Npc,
  type Result,
  type Target,
} from "./shared";
import { command, getState, makeCommand, subscribe, Trail } from "./client";
import { Journal, Modal, Portrait, Seal } from "./panels";
import { usePageArrival } from '../ui/ScreenMist';
import "./echo.css";
type Panel = "debate" | SceneTarget | "journal" | "end" | "pause" | null;
export function Investigation(p: {
  weather: WeatherClock;
  initial: Envelope;
  locked: boolean;
  ready: () => void;
  reduced: boolean;
  save: (s: Save) => void;
  progress: (turn: number, s: Save) => void;
  home: () => void;
  preview: Daypart | null;
  light: (d: Daypart | null) => void;
}) {
  const mode = p.initial.view.mode;
  const [v, setV] = useState(p.initial.view),
    [origin, setOrigin] = useState(p.initial.pose),
    [pose, setPose] = useState(origin),
    [stageKey, rebase] = useState(0);
  const [panel, show] = useState<Panel>(null),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [line, setLine] = useState<Result | null>(null),
    [drafts, setDrafts] = useState<Partial<Record<Npc, string>>>({}),
    [said, setSaid] = useState(""),
    [freshHeard, newHeard] = useState(false);
  const lock = useRef(false),
    pending = useRef<Command | null>(null),
    vref = useRef(v),
    local = useRef(pose),
    input = useRef<HTMLTextAreaElement>(null),
    composing = useRef(false),
    opened = useRef<Panel>(null),
    generation = useRef(0);
  vref.current = v;
  opened.current = panel;
  const trail = useRef<Trail | null>(null);
  if (!trail.current)
    trail.current = new Trail(
      origin,
      (at, h) => {
        if (
          at.place === local.current.place &&
          at.x === local.current.x &&
          at.y === local.current.y
        )
          setV((old) => (old.canHear === h ? old : { ...old, canHear: h }));
      },
      warn,
      (e) => {
        setV(e.view);
        setOrigin(e.pose);
        local.current = e.pose;
        setPose(e.pose);
        rebase((k) => k + 1);
      },
      mode,
    );
  const attune = (e: Envelope) => {
    if (e.view.revision < vref.current.revision) return;
    if (e.view.morning?.phase === 'visit' && (local.current.place !== e.pose.place || vref.current.morning?.phase !== 'visit')) {
      trail.current!.relocate(e.pose);
      local.current = e.pose;
      setOrigin(e.pose);
      setPose(e.pose);
      rebase(k => k + 1);
    }
    vref.current = e.view;
    setV(e.view);
  };
  useEffect(() => {
    const detach = subscribe(attune, mode);
    return () => {
      detach();
      trail.current?.dispose();
    };
  }, []);
  useEffect(() => {
    p.progress(v.turn, pose);
  }, [v.turn, pose.place]);
  function persist(s: Save) {
    local.current = s;
    setPose(s);
    p.save(s);
  }
  function close() {
    generation.current++;
    show(null);
    opened.current = null;
    warn("");
    setLine(null);
    setSaid("");
  }
  async function run(a: Action) {
    if (lock.current || p.locked) return false;
    const turn = generation.current;
    lock.current = true;
    wait(true);
    warn("");
    try {
      await trail.current!.flush();
      let c = pending.current;
      if (!c || JSON.stringify(c.action) !== JSON.stringify(a))
        c = makeCommand(a, vref.current.revision);
      pending.current = c;
      const e = await command(c, mode);
      pending.current = null;
      attune(e);
      if (generation.current !== turn) return false;
      setLine(e.result);
      if (a.kind === "talk" && e.result.committed) {
        setSaid(a.text);
        setDrafts((d) => ({ ...d, [a.npc]: "" }));
      }
      if (a.kind === "end" || a.kind === "visit") {
        close();
      }
      if (a.kind === "hear") newHeard(true);
      return e.result.committed;
    } catch (e) {
      if ((e as { status?: number }).status === 409) {
        pending.current = null;
        try {
          attune(await getState(mode));
        } catch {
          /* keep the actionable error */
        }
      }
      if (generation.current === turn) warn((e as Error).message);
      return false;
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  function open(k: Exclude<Panel, null>) {
    if (p.locked || lock.current) return;
    if (
      k === "end" &&
      mode === "first-morning" &&
      !['square','visit'].includes(vref.current.morning?.phase ?? '')
    )
      return;
    generation.current++;
    opened.current = k;
    show(k);
    warn("");
    setLine(null);
    setSaid("");
    if (k === "journal") newHeard(false);
  }
  async function home() {
    if (lock.current) return;
    try {
      await trail.current!.flush();
      p.home();
    } catch (e) {
      warn((e as Error).message);
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.repeat ||
        p.locked ||
        opened.current ||
        (mode === "first-morning" &&
          vref.current.morning?.phase === "choose") ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey
      )
        return;
      if (
        e.target instanceof Element &&
        e.target.closest("input,textarea,[contenteditable=true]")
      )
        return;
      if (e.code === "KeyJ") {
        e.preventDefault();
        open("journal");
      }
      if (e.code === "KeyT") {
        e.preventDefault();
        open("end");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [p.locked]);
  const npc = !v.morning && isNpc(panel) ? panel : null;
  useLayoutEffect(() => {
    if (npc) input.current?.focus();
  }, [npc]);
  const part = p.preview ?? dayparts[v.turn % 3],
    has = (id: string) => v.notes.some((n) => n.id === id),
    cost = npc ? talkCost(v, npc) : 0;
  const morning = v.morning;
  usePageArrival([mode, v.turn, morning?.phase, pose.place, panel].join('/'), p.locked);
  const sceneAction = (id: SceneTarget) => {
    if (morning?.phase === 'visit') open(id);
    else if (morning && (id === "qi" || id === "bai")) open("debate");
    else if (id !== "qi") open(id);
  };
  const label = (id: SceneTarget) =>
    morning?.phase === 'visit' ? (isNpc(id) ? people[id].name : id === 'qi' ? '戚守' : '值班簿') : morning
      ? id === "notice"
        ? "查看告示"
        : id === "bai"
          ? "白芷 · 争执"
          : "戚守 · 争执"
      : id === "qi"
        ? "戚守"
        : id === "notice"
          ? "读公告 · 免费"
          : id === "ledger"
            ? has("ledger")
              ? "重看值班簿"
              : v.turn % 3 === 1
                ? "翻看值班簿 · 2 行动"
                : "查看值班桌"
            : `与${people[id].name}交谈`;
  const closed = () => {
    if (!lock.current) close();
  };
  const clock = `${stamp(v.turn)} ｜ ${pose.place === "town" ? (Math.abs(pose.x - 44) < 12 && Math.abs(pose.y - 20) < 9 ? "钟楼广场" : "寂钟镇街区") : names[pose.place]}`;
  const typed = npc ? (drafts[npc] ?? "") : "";
  const maybeSent =
    pending.current?.action.kind === "talk" &&
    pending.current.action.npc === npc &&
    pending.current.action.text === typed;
  const canSend = !!typed.trim() && !busy && (v.ap >= cost || maybeSent);
  const send = (backup = false) => {
    if (npc && canSend)
      void run({
        kind: "talk",
        npc,
        text: typed,
        ...(backup ? { backup: true } : {}),
      });
  };
  return (
    <div className="echo-game" data-light={part}>
      <WalkStage
        deflection={v.danger}
        weather={p.weather}
        key={stageKey}
        initial={origin}
        part={part}
        reduced={p.reduced}
        ready={p.ready}
        locked={
          p.locked ||
          !!panel ||
          busy ||
          (!!morning && morning.phase !== "square" && morning.phase !== 'visit')
        }
        save={persist}
        step={(f) => trail.current!.add(f)}
        home={() => open("pause")}
        allowStep={morning?.phase === 'visit' ? next => !maps[next.place].doors.some(d => d.x === next.x && d.y === next.y) : morning ? inSquare : undefined}
        onBoundary={() => warn("本段已选地点。下个时段才能前往别处。")}
        ui={{
          turn: v.turn,
          actors: morning?.actors,
          label,
          action: sceneAction,
        }}
      />
      <div
        className="echo-hud"
        inert={!!panel || p.locked || morning?.phase === "choose"}
      >
        <div className="echo-dateline">
          <Seal icon="bell" />
          <span>
            {clock}
          </span>
        </div>
        <div className="echo-resources" aria-label="玩家状态">
          <span>
            <i>行动</i>
            <b>
              {v.ap}
              <em>/3</em>
            </b>
          </span>
          <span>
            <i>余音</i>
            <b>
              {v.residue}
              <em>/5</em>
            </b>
          </span>
          <span title="钟摆偏角越高，越危险">
            <svg
              className="echo-pendulum"
              viewBox="0 0 24 22"
              aria-hidden="true"
            >
              <path d="M2 15q10 10 20 0M3 14l2 2m7 2v2m7-4 2-2" />
              <g transform={`rotate(${deflectionRotation(v.danger)} 12 3)`}>
                <path d="M12 3v10" />
                <circle cx="12" cy="15" r="2" />
              </g>
            </svg>
            <i>偏角</i>
            <b>
              {v.danger}
              <em>/100</em>
            </b>
          </span>
        </div>
        <div className="echo-tools">
          <button className="echo-nav" onClick={() => open("journal")}>
            <Seal icon="book" />
            消息簿{freshHeard && <span className="echo-new">新</span>}
            <kbd>J</kbd>
          </button>
          <button className="echo-quiet" onClick={() => open("pause")}>
            菜单 <kbd>Esc</kbd>
          </button>
        </div>
        {morning?.phase === "square" && (
          <div className="morning-guide">
            白芷和戚守在钟下争执。靠近按 E；公告栏在广场西侧。
          </div>
        )}
        {morning?.phase === 'visit' && <div className="morning-guide">{pose.place === 'watch' ? '走近值班桌查簿，或找巡查员核对物件。' : pose.place === 'inn' ? '去柜台找柳三娘，核对那晚的见闻。' : '去药柜旁找白芷，查看封签。'}</div>}
        {morning?.phase === "noon" || morning?.phase === 'assembly-door' ? (
          <button className="echo-end" onClick={() => void home()}>
            返回木牌
          </button>
        ) : (
          <button className="echo-end" onClick={() => open("end")}>
            结束本段 <Seal icon="arrow" />
          </button>
        )}
      </div>
      {morning?.phase === "choose" && !p.locked && (
        <Modal
          label="选择首晨地点"
          onClose={() => {
            if (!busy) void home();
          }}
        >
          <small>修钟匠的委托　/　第 1 日 · 晨钟</small>
          <h2>三点十二分</h2>
          <p className="echo-copy">
            钟已经停了三天。镇长雇你来修钟，镇上的人只知道你叫「零」。他们不知道，你靠猜疑为生。
          </p>
          <div className="morning-place">
            <small>本段地点 · 首晨试玩</small>
            <h3>钟楼广场</h3>
            <p>钥匙协查告示刚贴出。白芷拦住了提灯的守夜人。</p>
          </div>
          <p>本段只能留在广场。午钟后，可去巡查所或酒馆追查。</p>
          {error && <p role="alert">{error}</p>}
          <div className="echo-actions">
            <button disabled={busy} onClick={() => void home()}>
              返回木牌
            </button>
            <button
              className="echo-primary"
              disabled={busy}
              onClick={() => void run({ kind: "chooseSquare" })}
            >
              确认留在钟楼广场
            </button>
          </div>
        </Modal>
      )}
      {(morning?.phase === "noon" || morning?.phase === 'assembly-door') && !panel && !p.locked && (
        <section className="morning-noon" aria-label="调查行程">
          <small>{stamp(v.turn)}　/　调查行程</small>
          <h2>{morning.phase === 'assembly-door' ? '集会将启' : '这一段，去哪里？'}</h2>
          <p>{morning.phase === 'assembly-door' ? '调查到此告一段落。集会尚未开放，可以翻看自己的会前记录。' : '巡查所核班次，酒馆访证人。选定后，本段不能改去别处。'}</p>
          <div className="echo-actions">{morning.places?.map(place => <button key={place} disabled={busy} onClick={() => void run({kind:'visit', place})}>确认去{names[place]}</button>)}</div>
          <button onClick={() => open("journal")}>翻开调查笔记 J</button>
        </section>
      )}
      {morning?.phase === 'visit' && panel && morning.actors.some(a => a.id === panel) && (
        <Modal label="现场调查" onClose={closed}>
          <small>{clock}　/　现场调查</small><h2>{label(panel as SceneTarget)}</h2>
          <p className="morning-line" aria-live="polite">{line?.text ?? (morning.leads?.some(o => o.target === panel) ? '选择要核对的事。重看已经取得的记录不耗行动。' : '手上还没有能与他核对的线索。')}</p>
          <div className="echo-actions">{morning.leads?.filter(o => o.target === panel).map(o => <button key={o.id} disabled={busy || o.cost > v.ap} onClick={() => void run({kind:'lead',id:o.id})}>{o.label} · {o.cost ? `${o.cost} 行动` : '重看免费'}</button>)}<button disabled={busy} onClick={closed}>收起</button></div>
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
      {morning && (panel === "debate" || panel === "notice") && (
        <Modal
          label={panel === "debate" ? "钟下的争执" : "广场公告"}
          onClose={closed}
        >
          <small>
            钟楼广场　/　{panel === "debate" ? "白芷 · 戚守" : "镇公所"}
          </small>
          <h2>{panel === "debate" ? "灯下的两个人" : "一纸协查"}</h2>
          <p className="morning-line" aria-live="polite">
            {line?.text ??
              (panel === "debate"
                ? "白芷捏着一截纸，戚守的灯还没收。你可以站在一旁，也可以凑近听。"
                : "木钉下压着镇公所新贴的告示。")}
          </p>
          <div className="echo-actions">
            {morning.options
              .filter((o) => (o.id === "notice") === (panel === "notice"))
              .map((o) => (
                <button
                  key={o.id}
                  disabled={busy || v.ap < o.cost}
                  onClick={() => void run({ kind: "morning", choice: o.id })}
                >
                  {o.label} · {o.cost ? `${o.cost} 行动` : "免费"}
                </button>
              ))}
            <button disabled={busy} onClick={closed}>
              收起
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
      {!panel && error && morning?.phase !== "choose" && (
        <div className="echo-toast" role="alert">
          {error}{" "}
          <button
            onClick={() => {
              warn("");
              void trail.current!.flush().catch((e) => warn(e.message));
            }}
          >
            {morning && error.includes("本段已选") ? "知道了" : "重试"}
          </button>
        </div>
      )}
      {panel === "journal" && (
        <Journal
          v={v}
          close={closed}
          onGuess={(text) => run({ kind: "guess", text })}
          busy={busy}
          error={error}
        />
      )}
      {npc && (
        <Modal
          label={`与${people[npc].name}交谈`}
          onClose={closed}
          className="echo-talk"
        >
          <Portrait npc={npc} key={npc} />
          <div className="echo-talk-body">
            <header>
              <h2>{people[npc].name}</h2>
              <small>{names[pose.place]} · 当面</small>
              <button className="echo-leave" onClick={closed} disabled={busy}>
                收起 <kbd>Esc</kbd>
              </button>
            </header>
            <div className="echo-lines" aria-live="polite">
              {said && <p className="echo-myline">我：{said}</p>}
              <p>
                {busy
                  ? "等对方开口……"
                  : (line?.text ??
                    (npc === "liu"
                      ? "说吧，客人。这回是问酒，还是问消息？"
                      : npc === "bai"
                        ? "我听着。你想问什么？"
                        : "什么事？从时辰说起。"))}
              </p>
              {line?.mode === "fallback" && (
                <small className="echo-backup">
                  备用回应 ·{" "}
                  {line.committed
                    ? "已按本地规则送达"
                    : "模型未能作答，未送达、未扣点"}
                </small>
              )}
            </div>
            {v.canHear && npc === "bai" && !busy && (
              <button
                className="echo-hear"
                onClick={() => void run({ kind: "hear" })}
              >
                听她说起柳掌柜 <Seal icon="arrow" />
              </button>
            )}
            {line && freshHeard && npc === "bai" && (
              <button className="echo-hear" onClick={() => open("journal")}>
                打开原话对读 <Seal icon="book" />
              </button>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!composing.current) send();
              }}
            >
              <label className="echo-sr" htmlFor="echo-say">
                要对{people[npc].name}说的原话
              </label>
              <textarea
                id="echo-say"
                ref={input}
                value={typed}
                readOnly={busy}
                maxLength={1200}
                rows={1}
                placeholder="把你想说的话告诉对方……"
                onChange={(e) => {
                  const text = e.target.value;
                  setDrafts((d) => ({ ...d, [npc]: text }));
                  if (line && !line.committed) setLine(null);
                }}
                onCompositionStart={() => {
                  composing.current = true;
                }}
                onCompositionEnd={() => {
                  composing.current = false;
                }}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    !composing.current &&
                    e.nativeEvent.keyCode !== 229
                  ) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <button className="echo-primary" disabled={!canSend}>
                {busy
                  ? "等待回应…"
                  : line && !line.committed
                    ? "重试原话"
                    : "说出口"}
              </button>
            </form>
            <div className="echo-talk-foot">
              <small>
                {cost ? `本段首次开口 · ${cost} 行动` : "本段追问 · 免费"}　
                {maybeSent && !busy
                  ? "送达待核对，可重试原话。"
                  : v.ap < cost
                    ? "行动不足，可先结束本段。"
                    : "Enter 发送"}
              </small>
              {line && !line.committed && (
                <button
                  disabled={busy || !typed.trim()}
                  onClick={() => send(true)}
                >
                  采用备用回应并送达
                </button>
              )}
            </div>
            {error && (
              <p className="echo-error" role="alert">
                {error}
              </p>
            )}
          </div>
        </Modal>
      )}
      {!morning && (panel === "notice" || panel === "ledger") && (
        <Modal
          label={panel === "notice" ? "广场公告" : "值班簿"}
          onClose={closed}
        >
          <div className="echo-heading">
            <div>
              <small>
                {names[pose.place]}　/　
                {panel === "notice" ? "公开告示" : "值班桌"}
              </small>
              <h2>{panel === "notice" ? "钟楼钥匙协查" : "巡夜值班簿"}</h2>
            </div>
          </div>
          <p className="echo-copy">
            {line?.text ??
              (panel === "notice"
                ? "灰蓝纸角压在木钉下。告示的下端，还有一行比正文细小的落款。"
                : has("ledger")
                  ? v.notes.find((n) => n.id === "ledger")!.text
                  : v.turn % 3 !== 1
                    ? "贺铁还守在桌旁。午钟后，他会出门巡街。"
                    : "值班桌空着。要核对那一夜的班次，得把压住的簿页翻出来。")}
          </p>
          {error && (
            <p role="alert" className="echo-error">
              {error}
            </p>
          )}
          <div className="echo-actions">
            {panel === "notice" ? (
              <>
                <button
                  disabled={busy}
                  onClick={() => void run({ kind: "notice" })}
                >
                  读公告 · 免费
                </button>
                <button
                  disabled={busy || (!has("duty") && !v.ap)}
                  onClick={() => void run({ kind: "inspect" })}
                >
                  看落款 · {has("duty") ? "免费" : "1 行动"}
                </button>
              </>
            ) : (
              <button
                disabled={
                  busy || (!has("ledger") && (v.turn % 3 !== 1 || v.ap < 2))
                }
                onClick={() => void run({ kind: "search" })}
              >
                {has("ledger") ? "重看抄页 · 免费" : "翻看并抄下 · 2 行动"}
              </button>
            )}
            <button onClick={closed} disabled={busy}>
              收起
            </button>
          </div>
        </Modal>
      )}
      {panel === "end" && (!morning || morning.phase === "square" || morning.phase === 'visit') && (
        <Modal label="结束本段" onClose={closed}>
          <small>{stamp(v.turn)}</small>
          <h2>让这一段过去？</h2>
          {morning && <p>已记下的线索会保留，错过的见闻不会补写。</p>}
          {error && <p role="alert">{error}</p>}
          <p className="echo-copy">
            尚余 {v.ap} 行动，不会留到下一段。进入{parts[(v.turn + 1) % 3]}
            后恢复到 3 点。
          </p>
          {error && (
            <p className="echo-error" role="alert">
              {error}
            </p>
          )}
          <div className="echo-actions">
            <button onClick={closed} disabled={busy}>
              再待一会
            </button>
            <button
              className="echo-primary"
              disabled={busy}
              onClick={() => void run({ kind: "end" })}
            >
              进入{parts[(v.turn + 1) % 3]}
            </button>
          </div>
        </Modal>
      )}
      {panel === "pause" && (
        <Modal label="游戏菜单" onClose={close}>
          <small>{clock}</small>
          <h2>在钟声之间</h2>
          <p className="echo-copy">
            WASD 或点击地面走动；靠近后按 E 或点提示。J 翻消息簿，T 结束本段。
          </p>
          <div className="echo-light">
            <LightDial part={part} change={p.light} disabled={false} />
            <small>
              {p.preview ? `正在预览${daylight[part].label}` : "跟随调查时段"}
              ，不会推进传闻。
            </small>
            <button onClick={() => p.light(null)}>跟随调查</button>
          </div>
          {error && <p className="echo-error">{error}</p>}
          <div className="echo-actions">
            <button onClick={close}>继续走动</button>
            <button onClick={() => void home()}>返回木牌主菜单</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
