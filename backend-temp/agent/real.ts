// 真实模型调用（OpenAI 兼容的 /chat/completions 接口）。
// 只要你的服务商支持这个格式（OpenAI、DeepSeek、通义、Moonshot、智谱、自建 vLLM/Ollama 等），
// 只改 agent/config.json 就行，不用改这个文件。接口格式不同时，改下面的 callModel。
// 返回模型输出的原始文本，规则层会解析并交给 guard.ts 校验；失败、超时、输出不合法都会自动用保底。

import type { AgentConfig, ModelRequest } from "./types.ts";

const SYSTEM_BASE =
  "你是文字推理游戏《低语钟楼》里的一个镇民角色。你只知道请求 JSON 的 ctx 里写的内容（人设、你的记忆、心理状态、你持有的证据），" +
  "不知道的事一律不要说，也不要编造 ctx 里没有的事实。只输出一个 JSON 对象，不要解释，不要代码块。";

const SYSTEM_DECIDE =
  "任务 decide：从 candidates 里选出你此刻最会做的一项。只能返回某个候选的 id 原文作为 intent；" +
  "如果该候选有 target，原样带上 target。可选字段：cite（你引用的证据或主张编号数组，必须出自 ctx.evidence 或 ctx.memories 的 id）、" +
  "attention（你最在意的线索编号）。格式：{\"intent\":\"B02:N04\",\"target\":\"N04\",\"cite\":[],\"attention\":\"\"}。" +
  "选择要符合人设、目标、心理状态和你的怀疑。";

const SYSTEM_SPEAK =
  "任务 speak：玩家刚对你说了 playerSaid，规则层已经决定了你的态度 intent，你只负责措辞，不要改变态度和事实。" +
  "用 ctx.npc.style 的口吻回答，不超过 limits.maxSentences 句，每句不超过 limits.maxCharsPerSentence 个字。" +
  "格式：{\"say\":\"……\"}。";

function systemFor(req: ModelRequest): string {
  const extra = req.task === "decide" ? SYSTEM_DECIDE : SYSTEM_SPEAK;
  return `${SYSTEM_BASE}\n角色：${req.ctx.npc.name}（${req.ctx.npc.title}），说话风格：${req.ctx.npc.style}。\n${extra}`;
}

function endpoint(baseUrl: string): string {
  const b = baseUrl.replace(/\/+$/, "");
  return b.endsWith("/chat/completions") ? b : `${b}/chat/completions`;
}

export async function callModel(req: ModelRequest, cfg: AgentConfig): Promise<string> {
  if (!cfg.baseUrl || cfg.baseUrl.startsWith("填写")) throw new Error("agent/config.json 的 baseUrl 还没填");
  if (!cfg.model || cfg.model.startsWith("填写")) throw new Error("agent/config.json 的 model 还没填");
  const key = (cfg.apiKeyEnv ? process.env[cfg.apiKeyEnv] : undefined) || cfg.apiKey;
  if (!key || key.startsWith("填写")) throw new Error(`没有密钥：在 agent/config.json 的 apiKey 里填，或设置环境变量 ${cfg.apiKeyEnv}`);

  const deadline = Date.now() + cfg.timeoutMs;
  const body = JSON.stringify({
    model: cfg.model,
    temperature: cfg.temperature,
    messages: [
      { role: "system", content: systemFor(req) },
      { role: "user", content: JSON.stringify({ task: req.task, ctx: req.ctx, candidates: req.candidates, playerSaid: req.playerSaid, intent: req.intent, limits: req.limits }) },
    ],
  });

  let lastErr: unknown;
  for (let attempt = 0; attempt <= cfg.maxRetries; attempt++) {
    const left = deadline - Date.now();
    if (left <= 0) break;
    try {
      const res = await fetch(endpoint(cfg.baseUrl), {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body,
        signal: AbortSignal.timeout(left),
      });
      if (!res.ok) {
        const detail = (await res.text()).slice(0, 200).replace(key, "***");
        throw new Error(`模型接口返回 ${res.status}：${detail}`);
      }
      const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const text = j.choices?.[0]?.message?.content;
      if (typeof text !== "string" || !text.trim()) throw new Error("模型返回为空");
      return text;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("调用超时");
}
