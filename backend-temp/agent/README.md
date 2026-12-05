# Agent 接入说明

规则层和大模型之间只有一条边界。你只需要改一个文件、复制一个配置，规则层不用动。

## 你要做的三步

1. 复制 `agent/config.example.json` 为 `agent/config.json`，填 `provider`、`baseUrl`、`model`。
   - `apiKeyEnv` 填**环境变量名**（默认 `LOW_WHISPER_API_KEY`），不要把密钥写进文件。`config.json` 已在 `.gitignore`，不会被提交。
   - 启动前在终端设置：Git Bash 用 `export LOW_WHISPER_API_KEY=你的密钥`，PowerShell 用 `$env:LOW_WHISPER_API_KEY="你的密钥"`。
2. 在 `agent/real.ts` 里实现 `callModel(req, cfg)`：把 `req` 发给你的模型，**返回模型输出的原始文本**（要求是一个 JSON 字符串）。
3. 用真实模式启动：`node scripts/serve.ts 8787 --real`。不加 `--real` 就一直用保底，不会调用你的模型。

## 接入点（只有这一处）

`agent/real.ts` 的 `callModel`。规则层通过 `agent/index.ts` 的 `runAgent` 调用它，调用发生在两个地方：

| 位置 | task | 触发时机 | 模型要返回什么 |
|---|---|---|---|
| `src/engine/npc.ts` `planBehaviors` | `decide` | 每段开始，每个地点最多 2 次（`budget.perLocationModelCalls`） | `{"intent":"候选id","target":"…","cite":["V001"],"attention":"V001"}` |
| `src/engine/dialogue.ts` `talk` | `speak` | 玩家和 NPC 说话后，生成台词 | `{"say":"≤2句，每句≤40字"}` |

`bubble` 任务已在类型里留了口，但本版气泡由规则层模板生成，没有调用模型。

## 请求里有什么（`ModelRequest`，见 `agent/types.ts`）

- `ctx.npc`：人设（姓名、身份、风格、目标、立场、软肋）。
- `ctx.memories`：该角色记忆库里**检索出的**条目（重要度 + 新近度 + 话题相关度，最多 8 条）。这是你设想的记忆库，模型只读不写。
- `ctx.psyche`、`ctx.mood`、`ctx.suspicion`（只含该角色自己 ≥30 的怀疑）、`ctx.evidence`（该角色持有的）、`ctx.present`（同地点的人）。
- `candidates`（decide 任务）：规则层生成的候选行动。**模型只能从里面选 `id`。**
- `playerSaid`、`intent`（speak 任务）：玩家原话，以及规则层已经判定好的意图。
- `limits`：句数、字数、气泡字数上限。
- `requestId`：唯一编号，重复请求复用结果。

请求里**没有**世界真值、别的角色的记忆和私有数值。模型不知道的东西不会泄露给它。

## 提示词建议

- 把 `ctx` 当作该角色「知道的全部」，明确告诉模型不要说角色不知道的事。
- decide：「只从 candidates 里选一个 id，只输出 JSON」。
- speak：用 `ctx.npc.style` 的口吻，`intent` 是规则层已定的结果，模型只负责措辞，不要改变态度和事实。
- 角色风格：沈砚庭官腔；贺铁简短条目；白芷轻声犹豫；戚守絮叨；柳三娘带价码的俏皮话；阿朔少言爱用省略号。

## 校验与保底（你不用管，但要知道）

`agent/guard.ts` 会检查模型输出，不合格就丢弃，改用 `agent/fake.ts` 的保底，游戏不中断：

- 不是 JSON，或缺字段。
- `intent` 不在候选里；`target` 与候选不符。
- `cite` 引用了该角色不知道的编号。
- 台词超过 2 句或单句超过 40 字。
- 调用超过 `timeoutMs`（默认 8000）或抛异常。

保底会计入统计。人工测试时打开 `http://127.0.0.1:8787/dev/replay`，看 `agent` 字段：`calls / ok / fallback / timeouts / invalid`，以及 `adopted` 里每次采纳的是 `model` 还是 `fallback`、原因是什么。`ok` 一直是 0 说明接口没通。

## 一个最小的 `real.ts` 示例（OpenAI 兼容接口）

```ts
import type { AgentConfig, ModelRequest } from "./types.ts";

export async function callModel(req: ModelRequest, cfg: AgentConfig): Promise<string> {
  const key = process.env[cfg.apiKeyEnv];
  if (!key) throw new Error(`环境变量 ${cfg.apiKeyEnv} 未设置`);
  const system = `你扮演「${req.ctx.npc.name}」（${req.ctx.npc.title}），风格：${req.ctx.npc.style}。` +
    `你只知道 context 里给出的内容。只输出一个 JSON 对象，不要解释。`;
  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model: cfg.model, temperature: cfg.temperature,
      messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify(req) }],
    }),
  });
  if (!res.ok) throw new Error(`模型接口 ${res.status}`);
  const j = (await res.json()) as { choices: { message: { content: string } }[] };
  return j.choices[0]?.message.content ?? "";
}
```

这只是示例，换成你自己的接口即可。规则层不关心你用哪家模型。
