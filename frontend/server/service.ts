import { readSave } from "../src/roam/world.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Duplex } from "node:stream";
import { WebSocketServer, WebSocket } from "ws";
import type { Plugin, ViteDevServer, PreviewServer } from "vite";
import { Sessions } from "./sessions.ts";
import { RuleError } from "./rules.ts";
import { cloudProvider, type Provider } from "./provider.ts";
import type { Mode } from "../src/echo/shared.ts";
const prefix = (mode: Mode) => (mode === "echo" ? "/api/echo" : "/api/morning");
const slot = (mode: Mode) =>
  mode === "echo" ? "lwt_echo_session" : "lwt_morning_session";
const tokenOf = (req: IncomingMessage, cookie: string) =>
  new RegExp(`(?:^|;\\s*)${cookie}=([a-f0-9]{64})(?:;|$)`).exec(
    req.headers.cookie ?? "",
  )?.[1] ?? "";
function sameOrigin(req: IncomingMessage) {
  try {
    const origin = req.headers.origin;
    return !origin || new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}
async function readBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const block of req) {
    const bytes = Buffer.isBuffer(block) ? block : Buffer.from(block);
    size += bytes.length;
    if (size > 16384) throw new RuleError("此次输入太长。");
    chunks.push(bytes);
  }
  try {
    // Decode once: a Chinese character may straddle two HTTP chunks.
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw Error();
    return value;
  } catch {
    throw new RuleError("请求格式无效。");
  }
}
function reply(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
  res.end(JSON.stringify(data));
}
export function createService(path: string, model: Provider) {
  const sessions = new Sessions(path),
    sockets = new WebSocketServer({
      noServer: true,
      clientTracking: false,
      maxPayload: 1024,
    }),
    clients = new Map<string, Set<WebSocket>>();
  const broadcast = (token: string) => {
    const data = JSON.stringify(sessions.snapshot(token));
    for (const ws of clients.get(token) ?? [])
      if (ws.readyState === WebSocket.OPEN) ws.send(data);
  };
  async function handle(
    req: IncomingMessage,
    res: ServerResponse,
    next: () => void,
  ) {
    const url = (req.url ?? "").split("?")[0];
    const mode = url.startsWith("/api/morning/") ? "first-morning" : "echo",
      base = prefix(mode),
      cookie = slot(mode);
    if (!url.startsWith(base + "/")) return next();
    if (req.method === "GET" && url === base + "/health")
      return reply(res, 200, {
        service:
          mode === "echo" ? "whisper-clock-echo" : "whisper-clock-morning",
      });
    if (!sameOrigin(req)) return reply(res, 403, { error: "不接受跨站请求。" });
    if (
      req.method === "POST" &&
      !req.headers["content-type"]?.startsWith("application/json")
    )
      return reply(res, 415, { error: "需要 JSON 请求。" });
    let token = tokenOf(req, cookie);
    try {
      if (req.method === "POST" && url === base + "/session") {
        const body = await readBody(req);
        if (body.reset === true && token && sessions.owns(token, mode)) {
          sessions.forget(token);
          for (const ws of clients.get(token) ?? []) ws.close(1000);
          token = "";
        }
        if (!token || !sessions.owns(token, mode)) {
          token = sessions.create(
            body.reset === true
              ? null
              : readSave(JSON.stringify(body.prior ?? null)),
            mode,
          );
          res.setHeader(
            "Set-Cookie",
            `${cookie}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000${req.headers.origin?.startsWith("https:") ? "; Secure" : ""}`,
          );
        }
        return reply(res, 200, sessions.snapshot(token));
      }
      if (!token || !sessions.owns(token, mode))
        return reply(res, 401, { error: "请从主菜单进入调查。" });
      if (req.method === "GET" && url === base + "/state")
        return reply(res, 200, sessions.snapshot(token));
      if (req.method === "POST" && url === base + "/walk") {
        const data = sessions.walk(token, await readBody(req));
        return reply(res, 200, { pose: data.pose, canHear: data.view.canHear });
      }
      if (req.method === "POST" && url === base + "/action") {
        const data = await sessions.act(token, await readBody(req), model);
        if (data.result?.committed) broadcast(token);
        return reply(res, 200, data);
      }
      reply(res, 404, { error: "没有这个入口。" });
    } catch (e) {
      reply(res, e instanceof RuleError ? 409 : 500, {
        error: e instanceof RuleError ? e.message : "调查服务暂不可用。",
      });
    }
  }
  function bind(server: NonNullable<ViteDevServer["httpServer"]>) {
    const upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
      const mode = req.url === "/api/morning/events" ? "first-morning" : "echo",
        base = prefix(mode);
      if (req.url !== base + "/events") return;
      const token = tokenOf(req, slot(mode));
      if (!sameOrigin(req) || !token || !sessions.owns(token, mode)) {
        socket.destroy();
        return;
      }
      sockets.handleUpgrade(req, socket, head, (ws) => {
        const set = clients.get(token) ?? new Set<WebSocket>();
        set.add(ws);
        clients.set(token, set);
        ws.send(JSON.stringify(sessions.snapshot(token)));
        ws.on("error", () => ws.terminate());
        ws.on("close", () => {
          set.delete(ws);
          if (!set.size) clients.delete(token);
        });
      });
    };
    server.on("upgrade", upgrade);
    server.once("close", () => {
      server.off("upgrade", upgrade);
      close();
    });
  }
  let stopped = false;
  function close() {
    if (stopped) return;
    stopped = true;
    for (const set of clients.values()) for (const ws of set) ws.terminate();
    sockets.close();
    sessions.close();
  }
  return { handle, bind, close };
}
export function echoPlugin(env: Record<string, string> = {}): Plugin {
  function setup(server: ViteDevServer | PreviewServer, preview: boolean) {
    const root = server.config.root,
      folder = join(root, ".echo-data");
    mkdirSync(folder, { recursive: true });
    const service = createService(
      join(folder, "town.sqlite"),
      cloudProvider({ ...process.env, ...env }),
    );
    server.middlewares.use((req, res, next) => {
      void service.handle(req, res, next);
    });
    if (server.httpServer) service.bind(server.httpServer);
    // Prototype art is dev-only; a capture build (`vite build --mode capture`) may opt in with LWT_LOCAL_ART=1.
    if (!preview || process.env.LWT_LOCAL_ART === "1")
      server.middlewares.use((req, res, next) => {
        const sprite = /^\/local-art\/sprite\/(N0[1-6])\.png$/.exec(req.url ?? "");
        if (sprite) {
          const file = join(root, ".echo-art", `sprite-${sprite[1]}.png`);
          if (!existsSync(file)) { res.statusCode = 404; res.end(); return; }
          res.setHeader("Content-Type", "image/png");
          res.end(readFileSync(file));
          return;
        }
        const portrait=/^\/local-art\/seven\/(N0[1-6])\.png$/.exec(req.url ?? '');
        if(portrait) {
          const names: Record<string,string> = {N01:'沈砚庭',N02:'贺铁',N03:'白芷',N04:'戚守',N05:'柳三娘',N06:'阿朔'};
          const id=portrait[1];
          const revised=join(root,'../项目资料/美术设计/试玩修订版/对话立绘',`${id}.png`);
          const file=process.env.LWT_PORTRAIT_SET==='original' || !existsSync(revised)
            ? join(root,'../项目资料/美术设计/对话立绘',`角色-${id}-${names[id]}.png`) : revised;
          if(!existsSync(file)){res.statusCode=404;res.end();return;}
          res.setHeader('Content-Type','image/png');
          res.end(readFileSync(file));return;
        }
        const m = /^\/local-art\/(liu|bai|he)\.webp$/.exec(
          (req.url ?? "").split("?")[0],
        );
        if (!m) return next();
        const file = join(root, ".echo-art", m[1] + ".webp");
        if (!existsSync(file)) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader("Content-Type", "image/webp");
        res.end(readFileSync(file));
      });
  }
  return {
    name: "whisper-clock-investigation",
    configureServer(s) {
      setup(s, false);
    },
    configurePreviewServer(s) {
      setup(s, true);
    },
  };
}
