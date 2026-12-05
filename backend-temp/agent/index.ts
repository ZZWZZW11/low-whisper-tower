// agent 入口：规则层只调用 runAgent。负责超时、重试、校验、保底，并把采纳的输出记入世界供回放。
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fakeAgent } from "./fake.ts";
import { guard, parseModelText } from "./guard.ts";
import type { AdoptedOutput, AgentConfig, ModelOutput, ModelRequest } from "./types.ts";

export interface AgentRuntime {
  mode: "fake" | "real";
  cfg: AgentConfig | null;
  stats: { calls: number; ok: number; fallback: number; timeouts: number; invalid: number };
}

export function createRuntime(root: string, forceFake = true): AgentRuntime {
  const path = join(root, "agent", "config.json");
  if (forceFake || !existsSync(path)) return { mode: "fake", cfg: null, stats: { calls: 0, ok: 0, fallback: 0, timeouts: 0, invalid: 0 } };
  const cfg = JSON.parse(readFileSync(path, "utf8")) as AgentConfig;
  return { mode: "real", cfg, stats: { calls: 0, ok: 0, fallback: 0, timeouts: 0, invalid: 0 } };
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/** 返回采纳结果。real 模式失败时用 fake 保底，并标明来源。 */
export async function runAgent(rt: AgentRuntime, req: ModelRequest, knownRefs: ReadonlySet<string>): Promise<AdoptedOutput> {
  rt.stats.calls++;
  if (rt.mode === "real" && rt.cfg) {
    try {
      const { callModel } = await import("./real.ts");
      const text = await withTimeout(callModel(req, rt.cfg), rt.cfg.timeoutMs);
      const g = guard(req, parseModelText(text), knownRefs);
      if (g.ok && g.output) {
        rt.stats.ok++;
        return { requestId: req.requestId, source: "model", output: g.output };
      }
      rt.stats.invalid++;
      return await fallback(rt, req, g.reason);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === "timeout") rt.stats.timeouts++;
      return await fallback(rt, req, msg);
    }
  }
  return await fallback(rt, req, "fake 模式", false);
}

async function fallback(rt: AgentRuntime, req: ModelRequest, reason: string, count = true): Promise<AdoptedOutput> {
  if (count) rt.stats.fallback++;
  const out: ModelOutput = (await fakeAgent(req)) ?? {};
  return { requestId: req.requestId, source: "fallback", reason, output: out };
}
