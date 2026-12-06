import { useEffect, useRef, useState } from "react";
import WalkStage from "../roam/WalkStage";
import { WeatherClock } from "../roam/weather";
import { maps, portal } from "../roam/world";
import { useReducedMotion } from "../ui/useReducedMotion";
import { playEntryMist } from '../ui/ScreenMist';
import {
  choosingForAssembly,
  people,
  playerMessage,
  readView,
  submit,
  type Fields,
  type Op,
  type Send,
  type View,
} from "./client";
import { entryPose, stageMarks } from "./map";
import { passHeaders } from "./session";
import { ACTIVITY_TICK_MS, activityStep, stepDuration, type ActivityState, type Visitor } from "./npcActivity";
import { FieldDesk, targetName } from "./FieldDesk";
import Portrait from './Portrait';
import { INTRO_NPCS, introPortrait } from './introScript';
import { EndingFilm } from './EndingFilm';
import { isEndingId } from './EndingArt';
import "../echo/echo.css";
import "./seven.css";

const nameOf = (id?: string) =>
  id === "PLAYER" ? "你" : (people[id as keyof typeof people] ?? "镇民");
const home = () => location.assign(location.pathname);
export default function Seven({ enteringFromMenu }: { enteringFromMenu: boolean }) {
  const entryMistPending = useRef(enteringFromMenu);
  const [v, setView] = useState<View | null>(null),
    [busy, wait] = useState(false),
    gate = useRef(false);
  const [message, say] = useState(""),
    [offline, disconnect] = useState(false),
    [desk, open] = useState<string | null>(null);
  const [ask, confirm] = useState<{
    op: Op;
    fields: Fields;
    text: string;
  } | null>(null);
  const [activity, setActivity] = useState<ActivityState>({});
  const activityLocked = useRef(false);
  activityLocked.current = !!desk || !!ask || offline;
  const visitor = useRef<Visitor | undefined>(undefined);
  const [ambient, setAmbient] = useState<{ id:string; say:string } | null>(null);
  useEffect(() => {
    setActivity({});
    if (!v || v.phase !== "act") return;
    let tick = 0;
    const anchors = stageMarks(v);
    const t = window.setInterval(() => {
      if (!activityLocked.current && !gate.current) setActivity(old => activityStep(anchors, old, tick++, visitor.current));
    }, ACTIVITY_TICK_MS);
    return () => window.clearInterval(t);
  }, [v?.time.day, v?.time.slot, v?.phase, v?.player.location, v?.here.map(n=>n.id).join(",")]);
  useEffect(() => {
    if (!v || v.phase !== "act" || desk || ask || offline || !v.here.length) { setAmbient(null); return; }
    let cancelled = false, timer = 0, clear = 0, i = 0;
    const poll = async () => {
      const id = v.here[i++ % v.here.length]!.id;
      try {
        const res = await fetch("/seven-api/ambient", { method:"POST", headers:{"content-type":"application/json", ...passHeaders()}, body:JSON.stringify({npc:id}) });
        const data = await res.json();
        if (!cancelled && data.say) { setAmbient({id, say:data.say}); clear = window.setTimeout(() => setAmbient(null), 5000); }
      } catch { /* 无模型响应时保持安静 */ }
      if (!cancelled) timer = window.setTimeout(poll, 18000);
    };
    void poll();
    return () => { cancelled = true; window.clearTimeout(timer); window.clearTimeout(clear); setAmbient(null); };
  }, [v?.time.day, v?.time.slot, v?.phase, v?.player.location, v?.here.map(n => n.id).join(","), !!desk, !!ask, offline]);
  const [weather] = useState(() => new WeatherClock()),
    reduced = useReducedMotion();
  useEffect(() => weather.connect(), [weather]);
  async function refresh() {
    if (gate.current) return;
    gate.current = true;
    wait(true);
    try {
      const current = await readView();
      if (!v || current.phase !== v.phase || current.player.location !== v.player.location || current.time.day !== v.time.day || current.time.slot !== v.time.slot) open(null);
      setView(current);
      disconnect(false);
      say(offline ? '已读回当前进度。' : '');
    } catch {
      disconnect(true);
      say("读不到当前进度。请确认七日局服务正在运行，再读一次。");
    } finally {
      gate.current = false;
      wait(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  useEffect(()=>{
    if (!message || desk || offline) return;
    const timer=window.setTimeout(()=>say(''),4000);
    return ()=>window.clearTimeout(timer);
  },[message,desk,offline]);
  async function write(op: Op, fields: Fields) {
    if (gate.current || offline) return;
    gate.current = true;
    wait(true);
    confirm(null);
    try {
      const reply = await submit(op, fields, crypto.randomUUID());
      if (op === 'choose' && v?.phase === 'choose_location' && reply.result.ok &&
          reply.view.phase === 'act' && entryPose(reply.view).place !== 'town') {
        entryMistPending.current = true;
      }
      setView(reply.view);
      say(playerMessage(op, reply.result));
      if (op==='conversation' && reply.result.data?.confirm) {
        const question=reply.view.here.find(n=>n.id===fields.npc)?.conversation?.question;
        confirm({op,fields:{npc:fields.npc,action:'confirm',token:reply.result.data.confirm},text:`${reply.result.data.say}\n追问：${question??'刚才的话题'}（消耗 1 行动）`});
      }
      if (v?.phase !== reply.view.phase || op === "new") open(null);
    } catch {
      disconnect(true);
      say("回执未收到，这一步可能已经生效。请先读回进度，核对行动与手记。");
    } finally {
      gate.current = false;
      wait(false);
    }
  }
  const send: Send = (op, fields = {}, text) => {
    if (gate.current || offline) return;
    if (text) confirm({ op, fields, text });
    else void write(op, fields);
  };
  function inspect(id: string) {
    say("");
    open(id);
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.isComposing || event.repeat || gate.current || offline || !v || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.code === 'Escape' && (ask || desk)) {
        event.preventDefault();
        if (ask) confirm(null); else open(null);
      } else if (!desk && !ask && (event.code === 'KeyJ' || (event.code === 'KeyT' && v.phase === 'act'))) {
        event.preventDefault();
        if (event.code === 'KeyJ') inspect('journal'); else send('end', {}, '敲钟结束本段？未用的行动不会保留。');
      }
    };
    window.addEventListener('keydown',key,true);
    return () => window.removeEventListener('keydown',key,true);
  }, [v, desk, ask, offline]);
  if (!v)
    return (
      <main className="seven seven-entry">
        <section className="seven-sheet">
          <small>寂钟镇 · 七日局</small>
          <h1>修钟匠的手记</h1>
          <p role="status">{message || "正在读入镇上的消息…"}</p>
          <button disabled={busy} onClick={refresh}>
            读回进度
          </button>
          <button onClick={home}>返回木牌</button>
        </section>
      </main>
    );
  const pose = entryPose(v),
    { day, slot, slotName } = v.time,
    { ap, echo, danger } = v.player;
  const phaseKey = [day, slot, v.phase, pose.place].join("-");
  const marks = stageMarks(v).map(a => {
    if (!a.figure) return a;
    const pos = activity[a.id] ?? a;
    return {...a, x:pos.x, y:pos.y, from: activity[a.id]?.from, stepMs: stepDuration(a.id), hit:{x:pos.x,y:pos.y-1,w:1,h:2}, ambient: ambient?.id === a.id ? ambient.say : ""};
  }),
    finished = v.phase === "ended" && v.result,
    vote = v.phase === "assembly_vote";
  const panel = !!desk || !!ask || vote || !!finished;
  const locked = panel || busy || offline;
  const person=v.here.find(n=>n.id===desk);
  const conversation=person && !ask && !offline;
  const feedback = busy ? '等候回音…' : message;
  const actionLabel=(id:string) => {
    const n=targetName(v,id);
    if(id.startsWith('N')) return `与${n}交谈`;
    if(id.startsWith('L')) return `查看${n}`;
    return `${['O06','O07','O04'].includes(id)?'翻看':'查看'}${n}`;
  };
  return (
    <div className="seven" data-phase={v.phase}>
      <WalkStage
        key={phaseKey}
        initial={pose}
        part={slot === "evening" ? "night" : slot}
        weather={weather}
        onVisitor={value => { visitor.current = value; }}
        reduced={reduced}
        locked={locked}
        ready={() => {
          if (!entryMistPending.current) return;
          entryMistPending.current = false;
          if (!finished && !vote) playEntryMist();
        }}
        save={() => {}}
        home={() => inspect("menu")}
        deflection={danger}
        allowStep={(p) => !portal(maps[p.place], p) && !marks.some(a => !!a.figure && ((a.x === p.x && a.y === p.y) || (a.from?.x === p.x && a.from?.y === p.y)))}
        onBoundary={() =>
          say(
            v.phase === "choose_location"
              ? "在门前按 E 选定地点。"
              : "本段留在此处。敲钟后可再选地点。",
          )
        }
        ui={{
          dock:true,
          assembly: !!v.assembly?.today && v.time.slot === "evening" && v.player.location === "L1",
          turn: day * 3 + ["morning", "afternoon", "evening"].indexOf(slot),
          actors: marks,
          action: inspect,
          label: actionLabel,
        }}
      />
      <header className="seven-hud">
        <div>
          <small>
            第 {day} 日 · {slotName}
          </small>
          <strong>
            {v.phase === "choose_location"
              ? "寂钟镇街口"
              : v.player.locationName}
          </strong>
        </div>
        <div className="seven-counts">
          行动 {ap}　余音 {echo}
          <br />
          铜针偏角 {danger}°
        </div>
      </header>
      {choosingForAssembly(v) && (
        <aside className="seven-assembly-notice" role="note">
          <strong>今晚集会 · 钟楼广场</strong>
          <span>想参加表态，请选「本段留在钟楼广场」。</span>
        </aside>
      )}
      <nav className="seven-tools" aria-label="调查工具">
        <button disabled={busy || !!ask} onClick={() => inspect('roster')}>镇民名册</button>
        <button disabled={busy || !!ask} onClick={() => inspect("journal")}>
          手记
        </button>
        {v.phase === "act" && (
          <button
            className={ap === 0 ? 'seven-bell-ready' : undefined}
            disabled={busy || offline || !!ask}
            onClick={() =>
              send("end", {}, "敲钟结束本段？未用的行动不会保留。")
            }
          >
            {ap === 0 ? '行动已用完 · 敲钟结束本段' : '敲钟 · 结束本段'}
          </button>
        )}
        <button disabled={busy || !!ask} onClick={() => inspect("menu")}>
          木牌
        </button>
      </nav>
      {(panel || offline) && (
        <aside className={'seven-sheet'+(conversation?' seven-dialogue':'')} data-material={desk==='O05'?'wood':desk==='O03'||desk==='O04'?'herbs':vote?'ballot':'folio'} aria-label={conversation?'现场对话':'现场手记'} key={phaseKey}>
          {conversation && <Portrait key={person.id} id={person.id}/>}
          <div className="seven-reading">
          {ask ? (
            <>
              <h2>确认行动</h2>
              <p>{ask.text}</p>
              <button autoFocus onClick={() => confirm(null)}>
                再想想
              </button>
              <button onClick={() => void write(ask.op, ask.fields)}>
                确认
              </button>
            </>
          ) : offline ? (
            <>
              <h2>等待钟楼回音</h2>
              <button disabled={busy} onClick={refresh}>
                读回进度
              </button>
              <button onClick={home}>返回木牌</button>
            </>
          ) : desk === "menu" ? (
            <>
              <h2>修钟匠木牌</h2>
              <p>服务运行期间可从木牌继续这局。</p>
              <button onClick={home}>返回主菜单</button>
              <button
                disabled={busy}
                onClick={() =>
                  send("new", {}, "覆盖当前七日局，从第一天上午重开？")
                }
              >
                重新开始
              </button>
            </>
          ) : desk === 'roster' ? (
            <section aria-label="镇民名册"><h2>镇民名册</h2><ul className="seven-roster">
              {INTRO_NPCS.map(n=><li key={n.id}><img src={introPortrait(n.id)} alt=""/><div><strong>{n.name} · {n.role}</strong><br/>{n.note}</div></li>)}
            </ul></section>
          ) : desk === "journal" ? null : finished ? (
            <>
              <small>
                {finished.ending} · 第 {day} 日收录
              </small>
              <h1>{finished.endingName}</h1>
              {isEndingId(finished.ending) && <EndingFilm key={finished.ending} id={finished.ending}/>}
              <p>{finished.reason}</p>
              <h3>最后的镇民名册</h3>
              <p>死者：{finished.casualties.join("、") || "无"}</p>
              <h3>钟声留下的因果</h3>
            {finished.chain.length ? (
                finished.chain.map((s, i) => <p key={i}>{s}</p>)
              ) : (
                <p>没有记录到死亡或离镇。</p>
              )}
              {v.fieldwork?.some(f=>f.step>0) && <section><h3>你经手的事</h3>{v.fieldwork.filter(f=>f.step>0).map(f=><p key={f.id}>{f.title} · {f.step}/{f.total}　{f.history.at(-1)}</p>)}</section>}
              <h3>你说过的谎</h3>
              <p>{finished.lies.join("；") || "没有留下谎言。"}</p>
              <button onClick={home}>返回木牌</button>
              <button
                onClick={() => send("new", {}, "覆盖此局，从第一天重新开始？")}
              >
                重开七日局
              </button>
            </>
          ) : vote ? (
            <>
              <small>钟楼广场 · 集会</small>
              <h2>轮到你表态</h2>
              <p>
                {nameOf(v.assembly?.accuser)}指认了{nameOf(v.assembly?.accused)}
                。
              </p>
              {(v.assembly?.accused === "PLAYER"
                ? ["反对"]
                : ["赞成", "反对", "弃权"]
              ).map((choice) => (
                <button
                  disabled={busy}
                  key={choice}
                  onClick={() =>
                    send(
                      "vote",
                      { choice },
                      `将表态记为「${choice}」并结算集会？`,
                    )
                  }
                >
                  {choice}
                </button>
              ))}
            </>
          ) : null}
          {desk && desk !== "menu" && desk !== 'roster' && (
            <div hidden={!!ask || offline}>
              <small>{person ? `${v.player.locationName} · 当面交谈` :desk === "journal" ? "随身物件" : "现场调查"}</small>
              <h2 className="seven-name">{targetName(v, desk)} {person && <small>{person.title}</small>}</h2>
              {feedback && !conversation && <p role="status" className="seven-status seven-inline">{feedback}</p>}
              <fieldset disabled={busy || !!ask || offline}>
                <FieldDesk key={desk} v={v} id={desk} send={send} />
              </fieldset>
            </div>
          )}
          {desk && !ask && !offline && (
            <button disabled={busy} onClick={() => open(null)}>
              {person?'告辞':'合上'}
            </button>
          )}
           </div>
           {conversation && <div className="seven-answer" role="status" aria-live="polite"><strong>{person.name}的回应</strong><p key={feedback}>{feedback || '等你开口。'}</p></div>}
         </aside>
      )}
      {feedback && (!panel || offline) && <footer className="seven-status seven-toast" role="status">{feedback}</footer>}
    </div>
  );
}
