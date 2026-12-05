// HTTP 服务：玩家端只拿可见视图。零依赖，用 node:http。轮询即可，WebSocket 以后再接。
// 用法：node scripts/serve.ts [端口] [种子]
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Game } from "../src/engine/game.ts";
import { playerView } from "../src/api/view.ts";
import type { LocId, NpcId } from "../src/core/types.ts";
import type { DialogueKind } from "../src/engine/dialogue.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.argv[2] ?? 8787);
const useReal = process.argv.includes("--real");
let seed = Number(process.argv[3] && !process.argv[3].startsWith("--") ? process.argv[3] : Date.now() % 100000);
let game = await Game.start({ root, seed, fakeAgent: !useReal });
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
  const s = (k: string) => (typeof b[k] === "string" ? (b[k] as string) : undefined);
  switch (op) {
    case "choose": return await game.chooseLocation(s("loc") as LocId);
    case "observe": return game.observe();
    case "eavesdrop": return game.eavesdrop(s("talk") ?? "");
    case "join": return game.join(s("talk") ?? "", s("text") ?? "", s("about"));
    case "search": return game.search(s("obj") ?? "");
    case "listen": return game.listen(s("npc") as NpcId);
    case "handle": return game.handle(s("obj") ?? "", (s("how") ?? "take") as "take");
    case "forge": return game.forge(s("npc") as NpcId, s("text") ?? "");
    case "destroy": return game.destroy(s("ev") ?? "");
    case "sever": return game.sever(s("npc") as NpcId);
    case "board": { const as = s("as"); return game.board(s("about") ?? "", s("text") ?? "", as ? (as as NpcId) : undefined); }
    case "echo": return game.echo();
    case "corrupt": return game.corrupt(s("npc") as NpcId, (s("method") ?? "money") as "money");
    case "false_witness": return game.falseWitness(s("npc") as NpcId, s("about") as NpcId, s("text") ?? "");
    case "talk": {
      const t: Parameters<Game["talk"]>[0] = { target: s("npc") as NpcId, kind: (s("kind") ?? "free") as DialogueKind };
      const text = s("text"); if (text) t.text = text;
      const about = s("about"); if (about) t.about = about;
      const ev = s("ev"); if (ev) t.evidenceId = ev;
      if (b["gift"] === true) t.gift = true;
      if (b["lie"] === true) t.fabricated = true;
      if (b["buy"] === true) t.buy = true;
      return await game.talk(t);
    }
    case "vote": return await game.vote((s("choice") ?? "弃权") as "弃权");
    case "end": return await game.endSlot();
    case "new": { seed = Number(b["seed"] ?? Date.now() % 100000); game = await Game.start({ root, seed, fakeAgent: !useReal }); done.clear(); return { ok: true, seed }; }
    default: return { ok: false, msg: `未知操作 ${op}` };
  }
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://x");
    if (req.method === "GET" && url.pathname === "/") return send(res, 200, readFileSync(join(root, "web", "index.html"), "utf8"), "text/html");
    if (req.method === "GET" && url.pathname === "/api/view") return send(res, 200, playerView(game));
    // 开发回放视图：只在本机，给团队核对因果。玩家端不要用。
    if (req.method === "GET" && url.pathname === "/dev/replay") {
      const w = game.w;
      return send(res, 200, { seed, result: w.result, suspicion: w.suspicion, trust: w.trust, psyche: Object.fromEntries(Object.entries(w.npcs).map(([k, n]) => [k, n.psyche])), plan: w.npcPlan, contradictions: w.contradictions, dangerLog: w.dangerLog, adopted: w.adopted.slice(-40), events: w.events.slice(-60), agent: game.rt.stats, mode: game.rt.mode });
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
}).listen(port, "127.0.0.1", () => console.log(`低语钟楼 demo：http://127.0.0.1:${port}  种子 ${seed}  agent=${useReal ? "real(失败自动保底)" : "fake"}`));
