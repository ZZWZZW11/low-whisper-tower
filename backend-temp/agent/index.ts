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

const PLACEHOLDER = /^填写/;

/** 读 agent/config.json。文件不存在或不是合法 JSON 返回 null。 */
export function readAgentConfig(root: string): AgentConfig | null {
  const path = join(root, "agent", "config.json");
  if (!existsSync(path)) return null;
  try { return JSON.parse(readFileSync(path, "utf8")) as AgentConfig; } catch { return null; }
}

/** 给页面和日志用的配置检查：只返回「有没有」，不返回任何值，密钥不会经过这里出去。 */
export function inspectConfig(root: string): { exists: boolean; filled: boolean; hasKey: boolean } {
  const cfg = readAgentConfig(root);
  if (!cfg) return { exists: false, filled: false, hasKey: false };
  const ok = (s: unknown): boolean => typeof s === "string" && s.trim() !== "" && !PLACEHOLDER.test(s);
  const envKey = cfg.apiKeyEnv ? process.env[cfg.apiKeyEnv] : undefined;
  return { exists: true, filled: ok(cfg.baseUrl) && ok(cfg.model), hasKey: ok(envKey) || ok(cfg.apiKey) };
}

/**
 * apiKey 是页面里输入的密钥：只放在内存里，优先于配置文件和环境变量，从不写盘。
 * 给了它就把 apiKeyEnv 清空，避免环境变量里的另一把密钥盖过去。
 */
export function createRuntime(root: string, forceFake = true, apiKey?: string): AgentRuntime {
  const stats = { calls: 0, ok: 0, fallback: 0, timeouts: 0, invalid: 0 };
  const cfg = forceFake ? null : readAgentConfig(root);
  if (!cfg) return { mode: "fake", cfg: null, stats };
  if (apiKey) { cfg.apiKey = apiKey; cfg.apiKeyEnv = ""; }
  return { mode: "real", cfg, stats };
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
