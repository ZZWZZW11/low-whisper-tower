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
import { setPass } from '../seven/session';
import { PageMistHost, ScreenMist, useScreenTrip } from "../ui/ScreenMist";
import { FREE_SLOT, fresh, readSave, type Save } from "./world";
import { animateTitle, titleArt } from "./paint";
import { LIGHT_KEY, readDaypart, type Daypart } from "./daylight";
import { RoamClock } from "./roamClock";
import { WeatherClock } from "./weather";
import { LightDial } from "./LightDial";
import "../ui/screen-mist.css";
import "./walk.css";
const WalkStage = lazy(() => import("./WalkStage"));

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
  const [free, setFree] = useState<Save | null>(null);
  const [preview, choose] = useState<Daypart | null>(loadLight);
  const [helpOpen, setHelpOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const { playing, trip, begin, ready, reduced } = useScreenTrip();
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
    if (helpOpen && !dialog.current?.open) dialog.current?.showModal();
  }, [helpOpen]);
  function light(d: Daypart | null) {
    clock.select(d ?? "morning");
    choose(d);
    put(LIGHT_KEY, d);
  }
  function roam() {
    if (trip || !begin(true)) return;
    setFree(readSave(stored(FREE_SLOT)) ?? fresh());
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
      ) : (
        <>
          <MenuSign
            clock
            locked={!!trip}
            onReady={ready}
            title="低语钟楼"
            sub={["寂钟镇", "三点十二分"]}
            paint={paint}
            animate={animate}
            action="进入七日局"
            onStart={() => { setPass(''); location.assign('?seven#enter-town'); }}
            onRoam={roam}
            onEndings={() => location.assign('?endings')}
            onIntro={() => location.assign('?seven#intro')}
            onHelp={() => setHelpOpen(true)}
          />
          <LightDial
            part={part}
            change={light}
            disabled={!!trip || helpOpen}
          />
          {helpOpen && (
            <dialog
              className="walk-dialog"
              aria-labelledby="dialog-heading"
              ref={dialog}
              onCancel={() => setHelpOpen(false)}
            >
              <h2 id="dialog-heading">操作说明</h2>
              <dl>
                <dt>七日局</dt>
                <dd>用 WASD、方向键或点击地面移动。走到钟楼下或建筑门前，按 E 选定本段地点。靠近人物或物件后按 E 交互，J 翻手记，T 敲钟结束本段。</dd>
                <dt>自由漫游</dt>
                <dd>自由逛镇，不推进七日局。靠近长椅或桌凳按 E 坐下，再按 E 或移动即可起身。右上角可换光照，Esc 返回木牌。</dd>
              </dl>
              <button onClick={() => setHelpOpen(false)}>返回木牌</button>
            </dialog>
          )}
        </>
      )}
      {trip && !reduced && <ScreenMist trip={trip} />}
    </div>
  );
}
const Seven = lazy(() => import('../seven/TownGate'));
const EndingReview = lazy(() => import('../seven/EndingReview'));
const params = new URLSearchParams(location.search);
const page = params.has('endings') ? <EndingReview/> : params.has('seven') ? <Seven/> : <App/>;
createRoot(document.getElementById('root')!).render(<><PageMistHost/><Suspense fallback={<p>正在入镇…</p>}>{page}</Suspense></>);
