import { useLayoutEffect, useRef } from "react";
import "./ui/title.css";
type SignProps = {
  locked: boolean;
  onReady: () => void;
  onStart: () => void;
  onHelp: () => void;
  onRoam?: () => void;
  onEndings?: () => void;
  onIntro?: () => void;
  title: string;
  sub: [string, string];
  action: string;
  clock?: boolean;
  paint: () => HTMLCanvasElement;
  animate?: (canvas: HTMLCanvasElement) => () => void;
};
export default function MenuSign({
  locked,
  onReady,
  onStart,
  onHelp,
  onRoam,
  onEndings,
  onIntro,
  title,
  sub,
  action,
  clock,
  paint,
  animate,
}: SignProps) {
  const scene = useRef<HTMLCanvasElement>(null),
    first = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const art = paint();
    scene.current!.width = art.width;
    scene.current!.height = art.height;
    scene.current!.getContext("2d")!.drawImage(art, 0, 0);
    onReady();
  }, [onReady, paint]);
  useLayoutEffect(() => animate?.(scene.current!), [animate]);
  useLayoutEffect(() => {
    if (!locked) first.current?.focus({ preventScroll: true });
  }, [locked]);
  return (
    <main inert={locked} className="town-title" aria-labelledby="town-name">
      <canvas
        ref={scene}
        width={480}
        height={270}
        aria-hidden="true"
        className="town-view"
      />
      <div className="town-mist" aria-hidden="true" />
      <div className="signpost">
        <div className="sign-head">
          <div className="sign-emblem" aria-hidden="true">
            <svg viewBox="0 0 32 18" shapeRendering="crispEdges">
              <path
                fill="currentColor"
                d={
                  clock
                    ? "M15 0h2v2h3v2h3v3h1v5l3 2v1H5v-1l3-2V7h1V4h3V2h3zM13 16h6v2h-6z"
                    : "M9 0h2v2h2v3h2v2h-2v2h3v3h2v2h-7v3H9v-3H2v-2h2V9h3V7H5V5h2V2h2zM22 3h2v2h2v3h2v2h-2v2h3v2h-5v3h-2v-3h-5v-2h3v-2h-2V8h2V5h2z"
                }
              />
            </svg>
          </div>
          <h1 id="town-name">{title}</h1>
          <p className="sign-chapter">
            {sub[0]} <span>·</span> {sub[1]}
          </p>
        </div>
        <nav
          className="sign-menu"
          aria-label="主菜单"
          onKeyDown={(e) => {
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            const buttons = Array.from(
              e.currentTarget.querySelectorAll("button"),
            );
            const i = buttons.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            buttons[
              (i + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) %
                buttons.length
            ].focus();
          }}
        >
          <button ref={first} onClick={onStart}>
            {action}
          </button>
          {onRoam && <button onClick={onRoam}>自由漫游</button>}
          {onEndings && <button onClick={onEndings}>结局放映室</button>}
          {onIntro && <button onClick={onIntro}>重温开场</button>}
          <button onClick={onHelp}>操作说明</button>
        </nav>
      </div>
      <div className="title-keys" aria-hidden="true">
        <kbd>↑ ↓</kbd> 选择 <kbd>Enter</kbd> 确认
      </div>
    </main>
  );
}
