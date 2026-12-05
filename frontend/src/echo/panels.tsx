import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { names } from "../roam/world";
import {
  people,
  stamp,
  type Npc,
  type Pair,
  type View,
  type Note,
} from "./shared";
import { changedSpans } from "./diff";
import { portraitUrl } from "./actors";
import { usePageArrival } from '../ui/ScreenMist';
export function Seal({ icon }: { icon: "book" | "time" | "bell" | "arrow" }) {
  const d = {
    book: "M3 5h5l4 2 4-2h5v13h-5l-4 2-4-2H3zM12 7v13",
    time: "M12 3v3m-6 1 2 2m10-2-2 2M4 13h2m12 0h2M8 17l4-7 4 7-4 3z",
    bell: "M5 16l2-3V9a5 5 0 0 1 10 0v4l2 3H5zM10 19h4M12 2v2",
    arrow: "M4 12h14m-6-6 6 6-6 6",
  }[icon];
  return (
    <svg className="echo-icon" aria-hidden="true" viewBox="0 0 24 24">
      <path d={d} />
    </svg>
  );
}
export function Modal({
  label,
  children,
  onClose,
  className = "",
}: {
  label: string;
  children: ReactNode;
  onClose: () => void;
  className?: string;
}) {
  const r = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const d = r.current!,
      origin = document.activeElement;
    d.showModal();
    return () => {
      d.close();
      if (origin instanceof HTMLElement && origin.isConnected)
        origin.focus({ preventScroll: true });
      else
        document
          .querySelector<HTMLElement>(".walk-surface")
          ?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      className={`echo-modal ${className}`}
      aria-label={label}
      ref={r}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {children}
    </dialog>
  );
}
export function Portrait({ npc }: { npc: Npc }) {
  const [bad, setBad] = useState(false),
    fallback = useMemo(() => portraitUrl(npc), [npc]);
  return (
    <figure className="echo-portrait">
      <img
        src={import.meta.env.DEV && !bad ? `/local-art/${npc}.webp` : fallback}
        data-pixel={!import.meta.env.DEV || bad}
        alt=""
        onError={() => setBad(true)}
      />
      <figcaption>{people[npc].role}</figcaption>
    </figure>
  );
}
const kinds = { seen: "我看见", said: "某人说", guess: "我推测" };
function Provenance({ n }: { n: Note }) {
  return (
    <footer className="echo-source">
      <span>{n.who}</span>
      <span>
        {stamp(n.turn)}　/　{names[n.place]}
      </span>
    </footer>
  );
}
function Comparison({ pair }: { pair: Pair | null }) {
  const lines = useMemo(
    () =>
      pair?.heard ? changedSpans(pair.original.text, pair.heard.text) : null,
    [pair?.original.text, pair?.heard?.text],
  );
  return (
    <div className="echo-spread">
      {([0, 1] as const).map((i) => {
        const n = i ? pair?.heard : pair?.original;
        return (
          <article className="echo-leaf" key={i}>
            <header>
              <span className="echo-leaf-no">{i ? "Ⅱ" : "Ⅰ"}</span>
              <h3>{i ? "后来听到的版本" : "我的原话"}</h3>
            </header>
            {n ? (
              <>
                <blockquote>
                  {lines
                    ? lines[i].map((s, k) =>
                        s.changed ? <mark key={k}>{s.text}</mark> : s.text,
                      )
                    : n.text}
                </blockquote>
                <Provenance n={n} />
              </>
            ) : (
              <p className="echo-blank">
                {i ? "尚未亲耳听见。" : "还没有在酒馆说起这件事。"}
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}
export function Journal({
  v,
  close,
  onGuess,
  busy,
  error,
}: {
  v: View;
  close: () => void;
  onGuess: (t: string) => Promise<boolean>;
  busy: boolean;
  error: string;
}) {
  const [tab, setTab] = useState<"echo" | "notes">(v.pair ? "echo" : "notes"),
    [kind, setKind] = useState<Note["kind"] | "all">("all");
  const [inference, write] = useState("");
  usePageArrival(tab === 'notes' ? `notes/${kind}` : tab);
  const notes = v.notes.filter((n) => kind === "all" || kind === n.kind);
  return (
    <Modal label="消息簿" onClose={close} className="echo-book">
      <header className="echo-heading">
        <div>
          <small>修钟匠 · 私人手记</small>
          <h2>消息簿</h2>
        </div>
        <button onClick={close} aria-label="合上消息簿">
          合上 <kbd>Esc</kbd>
        </button>
      </header>
      <nav className="echo-tabs" aria-label="消息簿页签">
        <button aria-pressed={tab === "notes"} onClick={() => setTab("notes")}>
          现场札记
        </button>
        {!v.morning && (
          <button aria-pressed={tab === "echo"} onClick={() => setTab("echo")}>
            回响对读
          </button>
        )}
      </nav>
      {tab === "echo" ? (
        <Comparison pair={v.pair} />
      ) : (
        <div className="echo-records">
          <div className="echo-filters">
            {(v.morning
              ? (["all", "seen", "said"] as const)
              : (["all", "seen", "said", "guess"] as const)
            ).map((k) => (
              <button
                key={k}
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
              >
                {k === "all" ? "全部" : kinds[k]}
              </button>
            ))}
          </div>
          {kind === "guess" && (
            <form
              className="echo-guess"
              onSubmit={async (e) => {
                e.preventDefault();
                if (inference.trim() && !busy && (await onGuess(inference)))
                  write("");
              }}
            >
              <label htmlFor="echo-guess">
                只写在自己的笔记里，不作为证词。
              </label>
              <input
                id="echo-guess"
                value={inference}
                maxLength={600}
                onChange={(e) => write(e.target.value)}
                placeholder="我推测……"
              />
              <button disabled={busy || !inference.trim()}>记下</button>
            </form>
          )}
          {error && (
            <p role="alert" className="echo-error">
              {error}
            </p>
          )}
          <div className="echo-entries">
            {notes.length ? (
              notes.map((n) => (
                <article key={n.id}>
                  <small>{kinds[n.kind]}</small>
                  <p>{n.text}</p>
                  <Provenance n={n} />
                </article>
              ))
            ) : (
              <p className="echo-blank">
                {v.notes.length
                  ? "这一栏尚无记录。"
                  : "纸上还没有字。广场公告栏贴着一张新告示。"}
              </p>
            )}
          </div>
        </div>
      )}
      <div className="echo-book-foot">
        <span>
          {tab === "echo" && v.pair?.heard
            ? "下划线标出措辞变化，不代表真伪。"
            : "只记你在场时看见、听见的事。"}
        </span>
        <span>寂钟镇</span>
      </div>
    </Modal>
  );
}
