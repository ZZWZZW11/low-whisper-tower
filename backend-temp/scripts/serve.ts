// HTTP 服务：玩家端只拿可见视图。零依赖，用 node:http。轮询即可，WebSocket 以后再接。
// 用法：node scripts/serve.ts [端口] [种子]
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Game } from "../src/engine/game.ts";
import { playerView } from "../src/api/view.ts";
import { dispatch } from "../src/api/dispatch.ts";
import { townSuspicion } from "../src/rules/town.ts";
import { inspectConfig, readAgentConfig } from "../agent/index.ts";
import { pingModel } from "../agent/real.ts";
import { Ambient } from "../src/engine/ambient.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.argv[2] ?? 8787);
// 本机共享单局，验证成功后签发新的通行证；世界进度与模型凭据独立。
let session = '';
let ambient = new Ambient();
const agent: { mode: "pending" | "real"; key?: string } = { mode: "pending" };
let seed = Number(process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : Date.now() % 100000);
const startGame = (s: number): Promise<Game> => Game.start({ root, seed: s, fakeAgent: agent.mode !== "real", ...(agent.key ? { apiKey: agent.key } : {}) });
let game = await startGame(seed);
/** 每局一个录像文件：start、每步操作、玩家标记的问题。node scripts/replay.ts <文件> 可以复现。 */
let recFile = "";
function startRecording(): void {
  mkdirSync(join(root, "runs", "play"), { recursive: true });
  recFile = join(root, "runs", "play", `${new Date().toISOString().replace(/[:.]/g, "-")}-seed${seed}.jsonl`);
  rec({ t: "start", seed, real: agent.mode === "real" });
}
/** 给页面看的模型状态：只有模式和计数，没有地址、模型名和密钥。 */
function agentStatus(): Record<string, unknown> {
  const st = inspectConfig(root);
  return { mode: agent.mode, configFilled: st.filled, stats: game.rt.stats };
}
function rec(o: Record<string, unknown>): void { try { appendFileSync(recFile, JSON.stringify(o) + "\n"); } catch { /* 录像写不进去不影响游戏 */ } }
startRecording();
/** 请求编号幂等：同一个请求编号只执行一次，重复提交返回上次结果。 */
const done = new Map<string, unknown>();

function send(res: ServerResponse, code: number, body: unknown, type = "application/json"): void {
  res.writeHead(code, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}
async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const t = Buffer.concat(chunks).toString("utf8");
  if (!t) return {};
  try { return JSON.parse(t) as Record<string, unknown>; } catch { return {}; }
}

async function handle(op: string, b: Record<string, unknown>): Promise<unknown> {
  if (op === "new") {
    seed = Number(b["seed"] ?? Date.now() % 100000);
    game = await startGame(seed);
    ambient = new Ambient();
    done.clear();
    startRecording();
    return { ok: true, seed };
  }
  if (op === "note") {
    // 玩家标记「这里有问题」：记下文字、当前位置和开发数值，之后可以回到这一步
    const text = typeof b["text"] === "string" ? (b["text"] as string).slice(0, 500) : "";
    const w = game.w;
    rec({ t: "note", text, at: `D${w.day}${w.slot}`, dev: { S: Math.round(townSuspicion(game.ctx) * 10) / 10, danger: w.player.danger, ap: w.player.ap, echo: w.player.echo, loc: w.player.location, phase: w.phase } });
    return { ok: true, msg: "已记下，开发那边可以回到这一步" };
  }
  const out = await dispatch(game, op, b);
  // 被「结算中」拒绝的请求不进录像：按顺序重放时这一步本来就不会发生
  const msg = (out as { msg?: string } | undefined)?.msg ?? "";
  if (!msg.includes("还在结算")) {
    const body = { ...b }; delete body["rid"];
    rec({ t: "op", op, body, ok: (out as { ok?: boolean } | undefined)?.ok !== false });
  }
  return out;
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://x");
    if (req.method === "GET" && url.pathname === "/") {
      // 仓库不带页面，前端由前端同事做。本机若放了 web/index.html 当调试页就返回它，没有就给一句说明。
      const page = join(root, "web", "index.html");
      if (existsSync(page)) return send(res, 200, readFileSync(page, "utf8"), "text/html");
      return send(res, 200, "低语钟楼后端，只有接口，没有页面。接入方式见 docs/frontend-api.md 的「前端必读」。", "text/plain");
    }
    const verified = !!session && req.headers.authorization === `Bearer ${session}`;
    if (req.method === 'GET' && url.pathname === '/api/agent') {
      const cfg = readAgentConfig(root);
      let provider = '';
      try { provider = new URL(cfg?.baseUrl ?? '').origin; } catch { /* incomplete configuration */ }
      return send(res, 200, { ...(verified ? agentStatus() : { mode: 'pending' }), verified, configFilled: inspectConfig(root).filled && !!provider, provider, model: cfg?.model });
    }
    if (!verified && !(req.method === 'POST' && url.pathname === '/api/agent/key'))
      return send(res, 401, { error: '请先验证模型 API Key' });
    if (req.method === "GET" && url.pathname === "/api/view") return send(res, 200, playerView(game));
    // 开发回放视图：只在本机，给团队核对因果。玩家端不要用。
    if (req.method === "GET" && url.pathname === "/dev/replay") {
      const w = game.w;
      return send(res, 200, { seed, result: w.result, suspicion: w.suspicion, trust: w.trust, psyche: Object.fromEntries(Object.entries(w.npcs).map(([k, n]) => [k, n.psyche])), plan: w.npcPlan, contradictions: w.contradictions, dangerLog: w.dangerLog, adopted: w.adopted.slice(-40), events: w.events.slice(-60), agent: game.rt.stats, mode: game.rt.mode });
    }
    // 校准成功只替换模型配置和本机通行证；不重开、不进录像或幂等表。
    if (req.method === "POST" && url.pathname === "/api/agent/key") {
      const b = await readBody(req);
      const key = typeof b["key"] === "string" ? (b["key"] as string).trim() : "";
      if (!key) return send(res, 200, { ok: false, msg: "请输入密钥" });
      const cfg = readAgentConfig(root);
      if (!inspectConfig(root).filled || !cfg) return send(res, 200, { ok: false, msg: "agent/config.json 不存在或没填 baseUrl、model，页面只管密钥，其余请先在文件里填好" });
      cfg.apiKey = key; cfg.apiKeyEnv = "";
      try { await pingModel(cfg); } catch (e) { return send(res, 200, { ok: false, msg: `连接失败：${e instanceof Error ? e.message : String(e)}` }); }
      agent.mode = "real"; agent.key = key;
      game.rt.cfg = cfg;
      game.rt.mode = 'real';
      session = randomBytes(32).toString('base64url');
      return send(res, 200, { ok: true, session, agent: agentStatus(), time: playerView(game).time, started: game.w.day !== 1 || game.w.slot !== 'morning' || game.w.phase !== 'choose_location' });
    }
    if (req.method === "POST" && url.pathname === "/api/ambient") {
      const b = await readBody(req);
      const currentGame = game;
      const result = await ambient.next(currentGame, typeof b["npc"] === "string" ? b["npc"] : "");
      return send(res, 200, game === currentGame ? result : { ok: true, say: "" });
    }
    if (req.method === "POST" && url.pathname.startsWith("/api/")) {
      const b = await readBody(req);
      const rid = typeof b["rid"] === "string" ? (b["rid"] as string) : "";
      if (rid && done.has(rid)) return send(res, 200, { replay: true, result: done.get(rid), view: playerView(game) });
      const out = await handle(url.pathname.slice(5), b);
      if (rid) done.set(rid, out);
      return send(res, 200, { result: out, view: playerView(game) });
    }
    send(res, 404, { error: "not found" });
  } catch (e) {
    send(res, 500, { error: e instanceof Error ? e.message : String(e) });
  }
}).listen(port, "127.0.0.1", () => console.log(`低语钟楼 demo：http://127.0.0.1:${port}  种子 ${seed}  agent=${agent.mode === "real" ? "real(失败自动保底)" : "等页面输入密钥"}`));
