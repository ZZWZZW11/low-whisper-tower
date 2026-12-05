import { lazy, Suspense, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import MenuSign from "../MenuSign";
import { ScreenMist, useScreenTrip } from "../ui/ScreenMist";
import "../ui/screen-mist.css";
import "./walk.css";
import { KEY, names, fresh, readSave, type Save } from "./world";
import { animateTitle, titleArt } from "./paint";
const WalkStage = lazy(() => import("./WalkStage"));
function load() {
  try {
    return readSave(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}
function App() {
  const [slot, setSlot] = useState(load),
    [panel, show] = useState<null | "help" | "reset">(null);
  const current = useRef(slot),
    dialog = useRef<HTMLDialogElement>(null);
  const { playing, trip, begin, ready, reduced } = useScreenTrip();
  useLayoutEffect(() => {
    if (panel) dialog.current?.showModal();
  }, [panel]);
  function save(s: Save) {
    current.current = s;
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* play in memory if storage unavailable */
    }
  }
  function start(s: Save) {
    if (begin(true)) {
      save(s);
      setSlot(s);
      show(null);
    }
  }
  return (
    <>
      {playing && slot ? (
        <Suspense fallback={null}>
          <WalkStage
            initial={slot}
            locked={!!trip}
            reduced={reduced}
            ready={ready}
            save={save}
            home={() => {
              if (begin(false)) setSlot(current.current);
            }}
          />
        </Suspense>
      ) : (
        <>
          <MenuSign
            clock
            locked={!!trip}
            onReady={ready}
            title="低语钟楼"
            sub={["寂钟镇", "自由漫游"]}
            paint={titleArt}
            animate={reduced ? undefined : animateTitle}
            action={slot ? "继续漫游" : "进入寂钟镇"}
            resume={
              slot
                ? `清晨 ｜ ${slot.place === "town" ? "寂钟镇街区" : names[slot.place]}`
                : undefined
            }
            onStart={() => start(slot ?? fresh())}
            onHelp={() => show("help")}
            onReset={() => show("reset")}
          />
          {panel && (
            <dialog
              ref={dialog}
              className="walk-dialog"
              aria-labelledby="dialog-heading"
              onCancel={() => show(null)}
            >
              <h2 id="dialog-heading">
                {panel === "help" ? "操作说明" : "回到钟楼广场？"}
              </h2>
              {panel === "help" ? (
                <>
                  <dl>
                    <dt>步行</dt>
                    <dd>使用方向键或 WASD。点击可走的地面，也能绕路抵达。</dd>
                    <dt>进出建筑</dt>
                    <dd>直接走过门槛。出门后会回到原来那条街。</dd>
                    <dt>返回主界面</dt>
                    <dd>按 Esc。位置和朝向自动保存在本机。</dd>
                  </dl>
                  <button onClick={() => show(null)}>返回主菜单</button>
                </>
              ) : (
                <>
                  <p>重新开始只重置本次漫游的位置。</p>
                  <button autoFocus onClick={() => show(null)}>
                    取消
                  </button>{" "}
                  <button onClick={() => start(fresh())}>重新开始</button>
                </>
              )}
            </dialog>
          )}
        </>
      )}
      {trip && !reduced && <ScreenMist trip={trip} />}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
