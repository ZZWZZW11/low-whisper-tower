import { advance, type Face, type Save } from "../roam/world.ts";
import type { Action, Command, Envelope, Mode, Result } from "./shared.ts";
const base = (mode: Mode) => (mode === "echo" ? "/api/echo/" : "/api/morning/");
async function api<T>(
  path: string,
  body?: unknown,
  mode: Mode = "echo",
): Promise<T> {
  let r: Response;
  try {
    r = await fetch(base(mode) + path, {
      method: body === undefined ? "GET" : "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(13500),
    });
  } catch {
    throw Error("没有收到调查服务的回应。原文已保留，可以重试。");
  }
  if (!r.headers.get("Content-Type")?.includes("application/json"))
    throw Error(
      "这个地址只返回地图页面，没有接入所选调查接口。请从 frontend 目录运行 npm.cmd run dev，再打开终端显示的本机地址。",
    );
  const v = await r.json().catch(() => null);
  if (!r.ok || !v)
    throw Object.assign(
      Error(v?.error ?? "调查服务尚未连接，请按启动说明运行。"),
      { status: r.status },
    );
  return v;
}
export const openSession = async (
  reset = false,
  prior: Save | null = null,
  mode: Mode = "echo",
) => {
  const e = await api<Envelope>("session", { reset, prior }, mode);
  if (e.view?.mode !== mode || !e.pose)
    throw Error("调查服务的版本不匹配。请在 frontend 目录重启开发服务后重试。");
  return e;
};
export class Trail {
  private pose: Save;
  private mode: Mode;
  private steps: Face[] = [];
  private sent: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private update: (p: Save, hear: boolean) => void;
  private failure: (e: string) => void;
  private restore: (v: Envelope) => void;
  constructor(
    pose: Save,
    update: (p: Save, hear: boolean) => void,
    failure: (e: string) => void,
    restore: (v: Envelope) => void,
    privateMode: Mode = "echo",
  ) {
    this.mode = privateMode;
    this.pose = pose;
    this.update = update;
    this.failure = failure;
    this.restore = restore;
  }
  add(face: Face) {
    this.steps.push(face);
    if (!this.timer)
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.flush().catch((e) => this.failure(e.message));
      }, 140);
  }
  relocate(pose: Save) {
    this.dispose();
    this.steps = [];
    this.pose = pose;
  }
  async flush(): Promise<void> {
    if (this.sent) await this.sent;
    if (!this.steps.length) return;
    const start = this.pose,
      steps = this.steps.splice(0, 64);
    const job = async () => {
      try {
        const p = await api<{ pose: Save; canHear: boolean }>(
          "walk",
          {
            start,
            steps,
          },
          this.mode,
        );
        this.pose = p.pose;
        this.update(p.pose, p.canHear);
      } catch (e) {
        this.steps.unshift(...steps);
        if ((e as { status?: number }).status === 409) {
          const latest = await getState(this.mode);
          let cursor = start,
            consumed = -1;
          // A response can be lost after SQLite committed. Match the acknowledged end of this exact batch.
          for (let i = 0; i < steps.length; i++) {
            cursor = advance(cursor, steps[i]);
            if (
              cursor.x === latest.pose.x &&
              cursor.y === latest.pose.y &&
              cursor.place === latest.pose.place
            )
              consumed = i + 1;
          }
          this.pose = latest.pose;
          if (consumed === steps.length) {
            this.steps.splice(0, consumed);
            this.update(latest.pose, latest.view.canHear);
            return;
          }
          this.steps = [];
          this.restore(latest);
        }
        throw e;
      }
    };
    this.sent = job().finally(() => {
      this.sent = null;
    });
    await this.sent;
    if (this.steps.length) await this.flush();
  }
  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
export const command = (c: Command, mode: Mode = "echo") =>
  api<Envelope & { result: Result }>("action", c, mode);
export const makeCommand = (action: Action, revision: number): Command => ({
  id: crypto.randomUUID(),
  revision,
  action,
});
export const getState = (mode: Mode = "echo") =>
  api<Envelope>("state", undefined, mode);
export function subscribe(onView: (v: Envelope) => void, mode: Mode = "echo") {
  let closed = false,
    ws: WebSocket | undefined,
    timer: ReturnType<typeof setTimeout>;
  const connect = () => {
    if (closed) return;
    ws = new WebSocket(
      `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${base(mode)}events`,
    );
    ws.onmessage = (e) => {
      try {
        const v = JSON.parse(e.data);
        if (Number.isInteger(v.view?.revision)) onView(v);
      } catch {
        /* resnapshot on reconnect */
      }
    };
    ws.onclose = () => {
      if (!closed) timer = setTimeout(connect, 1600);
    };
  };
  connect();
  return () => {
    closed = true;
    clearTimeout(timer);
    ws?.close();
  };
}
