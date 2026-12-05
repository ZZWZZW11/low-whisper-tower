import {
  lazy,
  Suspense,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
import MenuSign from "../MenuSign";
import { PageMistHost, ScreenMist, usePageArrival, useScreenTrip } from "../ui/ScreenMist";
import { FREE_SLOT, KEY, fresh, names, readSave, type Save } from "./world";
import { animateTitle, titleArt } from "./paint";
import { LIGHT_KEY, readDaypart, type Daypart } from "./daylight";
import { RoamClock } from "./roamClock";
import { WeatherClock } from "./weather";
import { LightDial } from "./LightDial";
import { openSession } from "../echo/client";
import { stamp, type Mode, type Envelope } from "../echo/shared";
import "../ui/screen-mist.css";
import "./walk.css";
const Investigation = lazy(() =>
  import("../echo/Investigation").then((m) => ({ default: m.Investigation })),
);
const WalkStage = lazy(() => import("./WalkStage"));

const PROGRESS = "jeekathon.whisperclock.echo.resume.v1";
const MORNING_PROGRESS = "jeekathon.whisperclock.first-morning.resume.v1";
function stored(k: string) {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function put(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* session still playable */
  }
}
function loadLight() {
  const v = stored(LIGHT_KEY);
  return v ? readDaypart(v) : null;
}
function App() {
  const [resume, setResume] = useState(() => stored(PROGRESS)),
    [morningResume, setMorningResume] = useState(() =>
      stored(MORNING_PROGRESS),
    ),
    [slot, setSlot] = useState<Mode>("first-morning"),
    [free, setFree] = useState<Save | null>(null),
    [preview, choose] = useState<Daypart | null>(loadLight),
    [env, setEnv] = useState<Envelope | null>(null),
    [panel, show] = useState<"help" | "reset" | "error" | "echo" | null>(null),
    [busy, wait] = useState(false),
    [error, warn] = useState("");
  const dialog = useRef<HTMLDialogElement>(null),
    busyRef = useRef(false),
    status = useRef(resume);
  const { playing, trip, begin, ready, reduced } = useScreenTrip();
  usePageArrival(playing ? null : panel ?? 'title', !!trip);
  const part = preview ?? "morning";
  const [weather] = useState(() => new WeatherClock());
  const [clock] = useState(() => new RoamClock(part, !document.hidden));
  useLayoutEffect(() => weather.connect(), [weather]);
  useLayoutEffect(() => {
    const sync = () => clock.setRunning(!document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      clock.setRunning(false);
    };
  }, [clock]);
  const paint = useCallback(
      () =>
        titleArt(part, weather.read(part, reduced), reduced, clock.minute()),
      [part, reduced, weather, clock],
    ),
    animate = useCallback(
      (canvas: HTMLCanvasElement) =>
        animateTitle(canvas, part, weather, clock, reduced),
      [part, weather, clock, reduced],
    );
  useLayoutEffect(() => {
    if (panel && !dialog.current?.open) dialog.current?.showModal();
  }, [panel]);
  function light(d: Daypart | null) {
    clock.select(d ?? "morning");
    choose(d);
    put(LIGHT_KEY, d);
  }
  function save(s: Save) {
    put(KEY, JSON.stringify(s));
  }
  function progress(turn: number, s: Save) {
    const t = `${stamp(turn)} ｜ ${names[s.place]}`;
    if (status.current !== t) {
      status.current = t;
      put(PROGRESS, t);
    }
  }
  function roam() {
    if (busyRef.current || trip || !begin(true)) return;
    setFree(readSave(stored(FREE_SLOT)) ?? fresh());
  }
  async function start(mode: Mode, reset = false) {
    setSlot(mode);
    if (busyRef.current || trip) return;
    busyRef.current = true;
    wait(true);
    warn("");
    try {
      const prior = reset || mode !== "echo" ? null : readSave(stored(KEY));
      const e = await openSession(reset, prior, mode);
      setFree(null);
      setEnv(e);
      if (mode === "echo") {
        save(e.pose);
        progress(e.view.turn, e.pose);
        setResume(status.current);
      } else {
        const t = stamp(e.view.turn);
        put(MORNING_PROGRESS, t);
        setMorningResume(t);
      }
      show(null);
      begin(true);
    } catch (err) {
      warn((err as Error).message);
      show("error");
    } finally {
      busyRef.current = false;
      wait(false);
    }
  }
  return (
    <div data-light={part}>
      {playing && free ? (
        <Suspense fallback={null}>
          <WalkStage
            initial={free}
            part={part}
            weather={weather}
            clock={clock}
            reduced={reduced}
            locked={!!trip}
            ready={ready}
            save={(s) => put(FREE_SLOT, JSON.stringify(s))}
            home={() => begin(false)}
          />
          <LightDial part={part} change={light} disabled={!!trip} />
        </Suspense>
      ) : playing && env ? (
        <Suspense fallback={null}>
          <Investigation
            weather={weather}
            initial={env}
            locked={!!trip}
            ready={ready}
            reduced={reduced}
            save={env.view.mode === "echo" ? save : () => {}}
            progress={
              env.view.mode === "echo"
                ? progress
                : (turn) => {
                    const t = stamp(turn);
                    put(MORNING_PROGRESS, t);
                    setMorningResume(t);
                  }
            }
            preview={preview}
            light={light}
            home={() => {
              setResume(status.current);
              begin(false);
            }}
          />
        </Suspense>
      ) : (
        <>
          <MenuSign
            clock
            locked={!!trip || busy}
            onReady={ready}
            title="低语钟楼"
            sub={["寂钟镇", "三点十二分"]}
            paint={paint}
            animate={animate}
            action="进入七日局"
            onStart={() => { location.search = '?seven'; }}
            resetLabel="重开首晨"
            extraAction={{
              label: resume
                ? "继续调查 · 值班簿上的空栏"
                : "调查切片 · 值班簿上的空栏",
              run: () => {
                setSlot("echo");
                show("echo");
              },
            }}
            onRoam={roam}
            morningAction={{label: morningResume ? '继续首晨演示' : '首晨演示 · 三点十二分', run: () => void start('first-morning')}}
            resume={morningResume ? `首晨演示 ｜ ${morningResume}` : undefined}
            onHelp={() => show("help")}
            onReset={() => {
              setSlot("first-morning");
              show("reset");
            }}
          />
          <LightDial
            part={part}
            change={light}
            disabled={!!trip || !!panel || busy}
          />
          {panel && (
            <dialog
              className="walk-dialog"
              aria-labelledby="dialog-heading"
              ref={dialog}
              onCancel={(e) => {
                if (busy) e.preventDefault();
                else show(null);
              }}
            >
              <h2 id="dialog-heading">
                {panel === "help"
                  ? "操作说明"
                  : panel === "error"
                    ? "暂时进不了镇"
                    : panel === "echo"
                      ? "值班簿上的空栏"
                      : slot === "echo"
                        ? "重新调查这段回响？"
                        : "重新开始首晨？"}
              </h2>
              {panel === "help" ? (
                <>
                  <dl>
                    <dt>七日局</dt><dd>走到钟楼下或建筑门前按 E 选定本段地点。靠近人物与物件行动，翻手记核对见闻，敲钟结束本段。当前服务运行期间可以续玩。</dd>
                    <dt>首晨 · 三点十二分</dt>
                    <dd>
                      确认本段留在钟楼广场，靠近白芷、戚守或西侧公告后按 E。J
                      翻笔记，T 确认到午钟。此模式一段只去一处。
                    </dd>
                    <dt>空栏切片 · 沿街调查</dt>
                    <dd>
                      用 WASD、方向键或点击地面移动。靠近公告、簿册或人物后，按
                      E 或点浮签。五栋建筑均可进出。
                    </dd>
                    <dt>自由漫游</dt>
                    <dd>
                      点长椅的一侧或酒馆桌凳，或在旁边按 E 落座。再按
                      E、方向键或点地面起身。右上角换光照，钟面每两秒走一分钟；Esc
                      返回木牌。漫游不改变调查。
                    </dd>
                    <dt>调查切片 · 发言与转述</dt>
                    <dd>
                      写下自己的话。每段向同一人首次成功开口花 1
                      行动，追问免费。J 打开消息簿，对照你亲耳听见的说法。
                    </dd>
                    <dt>钟声与光照</dt>
                    <dd>
                      T 确认结束本段，恢复 3 行动。Esc
                      菜单里的光照预览只改变画面。调查自动保存在本机服务中。
                    </dd>
                  </dl>
                  <button onClick={() => show(null)}>返回木牌</button>
                </>
              ) : panel === "echo" ? (
                <>
                  <p>
                    独立调查切片 ·
                    可自由进出五处室内，追踪一句话如何传回。不会改动首晨存档。
                  </p>
                  {resume && <p>{resume}</p>}
                  <button disabled={busy} onClick={() => void start("echo")}>
                    {resume ? "继续调查" : "进入空栏调查"}
                  </button>{" "}
                  {resume && (
                    <button disabled={busy} onClick={() => show("reset")}>
                      重开空栏
                    </button>
                  )}{" "}
                  <button disabled={busy} onClick={() => show(null)}>
                    返回木牌
                  </button>
                </>
              ) : panel === "error" ? (
                <>
                  <p>{error}</p>
                  {location.port !== "4186" && ["localhost", "127.0.0.1"].includes(location.hostname) && (
                    <p><a href={`http://${location.hostname}:4186/`}>打开本机调查入口（4186）</a></p>
                  )}
                  <p>调查不会切换成自由漫游。服务恢复后可直接续玩。</p>
                  <button disabled={busy} onClick={() => void start(slot)}>
                    重试连接
                  </button>{" "}
                  <button onClick={() => show(null)}>返回木牌</button>
                </>
              ) : (
                <>
                  <p>
                    只清除「
                    {slot === "echo" ? "值班簿上的空栏" : "三点十二分 · 首晨"}
                    」的进度。另一个调查存档与自由漫游位置不会改变。
                  </p>
                  <button autoFocus disabled={busy} onClick={() => show(null)}>
                    保留调查
                  </button>{" "}
                  <button
                    disabled={busy}
                    onClick={() => void start(slot, true)}
                  >
                    重新开始
                  </button>
                </>
              )}
            </dialog>
          )}
        </>
      )}
      {trip && !reduced && <ScreenMist trip={trip} />}
    </div>
  );
}
const Seven = lazy(() => import('../seven/Seven'));
createRoot(document.getElementById("root")!).render(<><PageMistHost />{new URLSearchParams(location.search).has('seven')
  ? <Suspense fallback={<p>正在入镇…</p>}><Seven /></Suspense> : <App />}</>);
