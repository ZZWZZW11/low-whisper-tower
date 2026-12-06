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
  "任务 speak：玩家刚对你说了 playerSaid。reply 是规则层已经定好的回应：stance 是你的态度（reveal 说出秘密、cover 给掩饰说法、evade 不想搭理、plain 普通回答），" +
  "reply.say 是这一轮你必须表达的完整意思。你只负责用 ctx.npc.style 的口吻把它说出来：意思必须完整，不能删减、不能只说一半、不能用省略号收尾，不能加 reply.say 之外的新事实。" +
  "reply.mustInclude 非空时，台词至少要出现其中一个词；reply.forbid 里的词一律不许出现。" +
  "不超过 limits.maxSentences 句，每句不超过 limits.maxCharsPerSentence 个字。格式：{\"say\":\"……\"}。";

function systemFor(req: ModelRequest): string {
  const extra = req.task === "decide" ? SYSTEM_DECIDE : req.reply?.publicAnswer
    ? "任务 speak：回答 playerSaid，只能依据 ctx 中的公开身份与记忆，不知道就说不知道，不要编造事实。用角色说话风格回答，不超过两句，每句不超过40字。输出 JSON：{\"say\":\"……\"}。"
    : SYSTEM_SPEAK;
  const memory = req.task === 'speak' ? '参考 ctx.sharedDialogue 中按日期保留的当面对话，理解玩家省略的人或事。player 是玩家的说法，不是你的见证；仍遵守这轮披露边界。' : '';
  return `${SYSTEM_BASE}\n角色：${req.ctx.npc.name}（${req.ctx.npc.title}），说话风格：${req.ctx.npc.style}。\n${extra}${memory}`;
}

function endpoint(baseUrl: string): string {
  const b = baseUrl.replace(/\/+$/, "");
  return b.endsWith("/chat/completions") ? b : `${b}/chat/completions`;
}

/** 找密钥：环境变量优先，其次配置里的 apiKey（页面输入的密钥会清空 apiKeyEnv，所以它优先）。 */
function resolveKey(cfg: AgentConfig): string {
  if (!cfg.baseUrl || cfg.baseUrl.startsWith("填写")) throw new Error("agent/config.json 的 baseUrl 还没填");
  if (!cfg.model || cfg.model.startsWith("填写")) throw new Error("agent/config.json 的 model 还没填");
  const key = (cfg.apiKeyEnv ? process.env[cfg.apiKeyEnv] : undefined) || cfg.apiKey;
  if (!key || key.startsWith("填写")) throw new Error("没有密钥：在页面里输入，或设置环境变量 LOW_WHISPER_API_KEY");
  return key;
}

/** 把错误信息里的密钥全部打码。接口有时会把收到的密钥回显在错误体里。 */
function redact(text: string, key: string): string {
  return text.split(key).join("***");
}

/** 连通性检查：发一句和游戏无关的 ping，只用来确认地址、模型名和密钥可用。失败抛出带原因的错误，密钥已打码。 */
export async function pingModel(cfg: AgentConfig): Promise<void> {
  const key = resolveKey(cfg);
  try {
    const res = await fetch(endpoint(cfg.baseUrl), {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: cfg.model, messages: [{ role: "user", content: "Hello" }] }),
      redirect: 'error',
      signal: AbortSignal.timeout(Math.max(cfg.timeoutMs, 20000)),
    });
    if (!res.ok) throw new Error(`模型接口返回 ${res.status}，请检查密钥、模型权限或服务状态`);
    const data = await res.json().catch(() => null);
    const reply = data?.choices?.[0]?.message?.content;
    if (typeof reply !== 'string' || !reply.trim()) throw new Error('服务没有返回模型回复，请核对服务地址和模型名');
  } catch (e) {
    if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) throw new Error('模型服务未及时响应，请重试');
    throw new Error(redact(e instanceof Error ? e.message : String(e), key));
  }
}

export async function callModel(req: ModelRequest, cfg: AgentConfig): Promise<string> {
  return callDialogueModel(cfg, systemFor(req), { task: req.task, ctx: req.ctx, candidates: req.candidates, playerSaid: req.playerSaid, intent: req.intent, reply: req.reply?.publicAnswer ? { stance: req.reply.stance, publicAnswer: true, mustInclude: req.reply.mustInclude } : req.reply, limits: req.limits });
}

/** Both dialogue and NPC decisions use the calibrated server-side transport. */
export async function callDialogueModel(cfg: AgentConfig, instruction: string, input: unknown): Promise<string> {
  const key = resolveKey(cfg);

  const deadline = Date.now() + cfg.timeoutMs;
  const body = JSON.stringify({
    model: cfg.model,
    temperature: cfg.temperature,
    messages: [
      { role: "system", content: instruction },
      { role: "user", content: JSON.stringify(input) },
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
        redirect: 'error',
        signal: AbortSignal.timeout(left),
      });
      if (!res.ok) {
        const detail = redact((await res.text()).slice(0, 200), key);
        throw new Error(`模型接口返回 ${res.status}：${detail}`);
      }
      const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const text = j.choices?.[0]?.message?.content;
      if (typeof text !== "string" || !text.trim()) throw new Error("模型返回为空");
      return text;
    } catch (e) {
      lastErr = e instanceof Error ? new Error(redact(e.message, key)) : e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("调用超时");
}
