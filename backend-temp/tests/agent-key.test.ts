// 页面输入密钥：只放内存、优先于环境变量、错误信息里打码、配置检查不返回任何值。
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { createRuntime, inspectConfig } from "../agent/index.ts";
import { pingModel } from "../agent/real.ts";
import type { AgentConfig } from "../agent/types.ts";

function fakeRoot(cfg: Partial<AgentConfig>): string {
  const root = mkdtempSync(join(tmpdir(), "lw-agent-"));
  mkdirSync(join(root, "agent"));
  writeFileSync(join(root, "agent", "config.json"), JSON.stringify({ provider: "openai-compatible", baseUrl: "http://127.0.0.1:1/v1", model: "m", apiKeyEnv: "LW_TEST_KEY_ENV", apiKey: "", timeoutMs: 2000, maxRetries: 0, temperature: 0.5, ...cfg }));
  return root;
}

test("inspectConfig 只返回有没有，不返回任何值", () => {
  const root = fakeRoot({});
  const st = inspectConfig(root);
  assert.deepEqual(Object.keys(st).sort(), ["exists", "filled", "hasKey"]);
  assert.equal(st.exists, true);
  assert.equal(st.filled, true);
  assert.equal(st.hasKey, false, "密钥留空");
  rmSync(root, { recursive: true });
});

test("配置里是「填写…」占位时不算填好", () => {
  const root = fakeRoot({ baseUrl: "填写，例如 https://x", model: "填写模型名" });
  assert.equal(inspectConfig(root).filled, false);
  rmSync(root, { recursive: true });
});

test("没有配置文件：保底模式，不报错", () => {
  const root = mkdtempSync(join(tmpdir(), "lw-agent-"));
  assert.equal(inspectConfig(root).exists, false);
  assert.equal(createRuntime(root, false).mode, "fake");
  rmSync(root, { recursive: true });
});

test("页面输入的密钥优先于环境变量，并且清掉 apiKeyEnv", () => {
  const root = fakeRoot({});
  process.env["LW_TEST_KEY_ENV"] = "ENV-KEY";
  try {
    const rt = createRuntime(root, false, "PAGE-KEY");
    assert.equal(rt.mode, "real");
    assert.equal(rt.cfg?.apiKey, "PAGE-KEY");
    assert.equal(rt.cfg?.apiKeyEnv, "");
  } finally { delete process.env["LW_TEST_KEY_ENV"]; rmSync(root, { recursive: true }); }
});

test("forceFake 时即使给了密钥也不连模型", () => {
  const root = fakeRoot({});
  assert.equal(createRuntime(root, true, "K").mode, "fake");
  rmSync(root, { recursive: true });
});

test("连接失败时，接口回显的密钥在错误信息里被打码", async () => {
  const srv = createServer((req, res) => { res.writeHead(401, { "content-type": "application/json" }); res.end(JSON.stringify({ error: `bad ${req.headers.authorization}` })); });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const port = (srv.address() as AddressInfo).port;
  const cfg: AgentConfig = { provider: "x", baseUrl: `http://127.0.0.1:${port}/v1`, model: "m", apiKeyEnv: "", apiKey: "TOP-SECRET-123", timeoutMs: 2000, maxRetries: 0, temperature: 0.5 };
  try {
    await assert.rejects(() => pingModel(cfg), (e: Error) => {
      assert.ok(e.message.includes("401"), e.message);
      assert.ok(!e.message.includes("TOP-SECRET-123"), `密钥不能出现在错误里：${e.message}`);
      return true;
    });
  } finally { srv.close(); }
});

test("没有密钥时给出明确提示，且不请求网络", async () => {
  const cfg: AgentConfig = { provider: "x", baseUrl: "http://127.0.0.1:1/v1", model: "m", apiKeyEnv: "", apiKey: "", timeoutMs: 2000, maxRetries: 0, temperature: 0.5 };
  await assert.rejects(() => pingModel(cfg), /没有密钥/);
});
