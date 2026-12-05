# 前端接口与选项卡清单

给前端和美术看：玩家每一段能点什么、点了之后后端返回什么、前三天会遇到哪些剧情节点。以后端代码为准，本文件不是规则书。

## 前端必读

**1. 先请求玩家输入密钥，通过后才能开始游戏。**后端不保存密钥，每次服务重启都要重新输入；没有通过验证，除 `GET /api/agent` 和 `POST /api/agent/key` 外的所有接口都返回 401。流程：

1. `GET /api/agent`：看 `verified`、`configFilled`、`provider`、`model`。`configFilled` 为 false 说明服务端的 `agent/config.json` 没填好 `baseUrl` 和 `model`，提示去填，不要让玩家输入密钥。
2. 弹出密钥输入界面，**只有一个密钥输入框**。服务地址和模型名由后端的 `agent/config.json` 提供，前端只读出来给玩家核对，不让改。
3. `POST /api/agent/key`，体 `{"key":"…"}`。后端先向模型接口发一句无关的测试请求，收到模型回复才算通过。成功返回 `{ok:true, session, agent, time, started}`；失败返回 `{ok:false, msg}`，`msg` 原样显示，让玩家重试（地址不对、密钥错、超时都很常见）。验证**不重开局**，`started` 表示这一局已经玩过，可以显示「继续」。
4. 之后每个请求（`view`、所有行动、`/dev/replay`）都带头 `Authorization: Bearer <session>`。任何接口返回 401 就回到密钥界面重新验证。

要点：
- 密钥只发给 `POST /api/agent/key` 这一个请求，**不要**存进 `localStorage`、cookie、URL、日志，也不要放进别的请求。`session` 是后端签发的随机通行证，不是密钥，可以放在 `sessionStorage` 用于刷新续玩。
- 后端把密钥只放在进程内存里：不写文件，不进录像，任何接口都不会返回它，错误信息里会打码。另一个浏览器验证成功会替换旧的 `session`（当前是单人单局）。
- 验证通过之后，NPC 的台词走真实模型。模型超时或输出不合格，那一句会回到保底台词，游戏不中断。每句对话的 `result.data.source` 是 `model` 或 `fallback`（`data.reason` 是原因），可以显示出来。`GET /api/agent`（已验证时）的 `stats`（`calls`、`ok`、`fallback`、`invalid`）能看出模型有没有真的在工作。

**2. 对话回话带状态标签，要展示。**`talk` 的 `result.data` 里有 `tag`（说实话、在撒谎、不想搭理你、如实转述、不清楚、回应）和 `stance`，`result.msg` 里已经带了 `【标签】`。标签对玩家完全可信。只显示 `data.say` 会丢掉标签。

**3. 玩家输入最多 100 字**，输入框直接限制。超过后端会拒绝，不扣行动点。

**4. 对话、结束本段、集会表态需要等待。**请求返回前把按钮禁用。等待期间发来的其他操作返回 `ok=false`「上一个操作还在结算，请稍等」，这不是错误，提示一下就行。

**5. 每个请求带 `rid`**，重复的 `rid` 只执行一次。

**6. `/dev/replay` 含 NPC 私有数值，玩家端不要请求。**

**7. 启动后端：**`node scripts/serve.ts 8787`（Node ≥ 24，原生运行 TypeScript，不需要构建）。先照 `agent/config.example.json` 复制出 `agent/config.json`，填 `baseUrl` 和 `model`，`apiKey` 留空。这个文件不进仓库。

## 通信

正式七日局入口先读 `GET /api/agent`。未验证时只返回模型配置状态与服务标识。将玩家输入的 `key` 通过 `POST /api/agent/key` 测试；成功返回 `{ok, session, time, started, agent}`，失败返回 `{ok:false,msg}`。验证不重开，不写入行动录像。读取 `view`、提交行动均须带 `Authorization: Bearer <session>`；401 时回到密钥页。模型密钥不得充当通行证。开发回放同样要求验证，正式玩家端不请求它。

demo 用 HTTP，POST 到 `/api/<操作>`，请求体 JSON。正式版要换 WebSocket，操作名和字段不变。

- 每次请求带 `rid`（唯一字符串）。重复的 `rid` 只执行一次，返回上次结果，响应里带 `replay: true`。
- 响应：`{ result, view }`。`result` 是这次操作的结果：`ok`、`msg`（可直接显示的中文）、`data`（可选）。`view` 是操作之后的玩家可见状态。
- `GET /api/view` 取当前玩家可见状态。
- `GET /dev/replay` 是开发回放，含 NPC 私有数值，**玩家端不要用**。

## 玩家可见状态 `view`

定义在 `src/api/view.ts` 的 `PlayerView`。

| 字段 | 内容 |
|---|---|
| `time` | `day`（1–7）、`slot`（morning/afternoon/evening）、`slotName` |
| `phase` | `choose_location` 选址；`act` 行动；`assembly_vote` 等玩家集会表态；`ended` 终局 |
| `player` | 地点、AP、余音、危险值、是否存活 |
| `choices` | 地点选项卡：`loc`、`name`、`open`、`reason`（锁门或封闭时的提示） |
| `here` | 在场 NPC：`id`、`name`、`title`、`distance`（格）、`bondLevel`（被拉拢等级 0–2）、`bubble`（心声） |
| `scene` | 玩家所在地点正在发生的 NPC 交谈：默认 `lines` 为空（听不清）；旁听或加入后有完整对话 |
| `announcements` | 晨钟公告 |
| `clueBook` | 消息簿（线索） |
| `evidence` | 玩家持有的证据 |
| `assembly` | 集会日信息，等表态时带 `accused`、`accuser` |
| `actions` | 当前可用的行动按钮，见下 |
| `result` | 终局后才有：结局编号和名称、原因、因果链、玩家说过的谎、死亡名单、是否已满足胜利计数 |

心声 `bubble.detail`：`full` 完整短句（≤2 格），`keyword` 只有关键词（3–5 格），`icon` 只有情绪图标。情绪 `mood`：惧、愧、贪、躁、疑、静。心声可能是错的，这是设计。

`view` 里**没有** NPC 的怀疑值、信任值、心理数值。

## 选项卡对应的操作

### 选址（`phase = choose_location`）

| 操作 | 字段 | 说明 |
|---|---|---|
| `choose` | `loc` | 选 `choices` 里 `open` 为真的地点。夜里 L2、L5 显示「锁门」，仍可选，属于擅入 |

### 行动（`phase = act`），受 `view.actions` 控制

| 操作 | 字段 | 成本 | 说明 |
|---|---|---|---|
| `observe` | 无 | 1 AP | 拿一条场景线索，或看一个 NPC 的心声 |
| `talk` | `npc`、`kind`、`text`、`about`、`ev`、`gift`、`lie`、`buy` | 1 AP | 见下「交谈」 |
| `search` | `obj` | 2 AP | 可搜：O04 清点册、O06 值班簿、O07 账本。附近有人盯着会被打断 |
| `listen` | `npc` | 1 AP + 1 余音 | 倾听心声，可能被察觉 |
| `eavesdrop` | `talk`（谈话编号） | 1 AP | 旁听 NPC 之间的交谈，距离 ≤3 格 |
| `join` | `talk`、`text`、`about` | 1 AP | 加入 NPC 交谈，距离 ≤2 格，最多 2 轮 |
| `handle` | `obj`、`how` | 1–2 AP | 钥匙线：`obj=O08 how=take`（在磨坊取钥匙）；`obj=KEY` 配 `how=give_mayor / give_shao / hide` |
| `forge` | `npc`、`text` | 2 AP + 1 余音 | 伪造物证 |
| `destroy` | `ev` | 1 AP | 销毁证据 |
| `sever` | `npc` | 3 余音 | 断弦，夜间，危险值 ≥40 |
| `board` | `about`、`text`、`as`（可选） | 1 AP | 酒馆酒牌留话。带 `as=NPC编号` 是借声（余音 1，危险值 ≥20） |
| `echo` | 无 | 1 余音 | 回声：下一段有人转述你上一句指控 |
| `corrupt` | `npc`、`method` | 1 AP | 拉拢。`method`：money、info、promise、deed |
| `false_witness` | `npc`、`about`、`text` | 1 AP | 2 级被拉拢者作伪证 |
| `end` | 无 | 无 | 结束本段。没选地点时返回 `ok=false`「请先选地点」，时间不推进 |
| `note` | `text` | 无 | 试玩标记：记下当前这一步，供开发重放。不改变游戏状态，不受阶段限制 |

### 输入限制

- 玩家输入的文本（`talk`、`join`、`forge`、`board`、`false_witness` 的 `text`）最多 100 个字，按字符数算（上限是 `params.json` 的 `input.maxTextLen`）。超过会被拒绝，`ok=false`、`msg` 为「话太长了，最多 100 个字」，不扣行动点。建议前端输入框直接限制 100 字。
- NPC 编号只能是 N01–N06，地点只能是 `choices` 里列出的编号，证据编号只能用 `view.evidence` 里的。非法值一律返回 `ok=false`，不会报错。
- 酒牌留话和借声的对象、作伪证指向的对象必须还在镇上（活着且没逃）。
- 对话的 `about` 可以是已死者，话照说，但不会给死者加怀疑。
- 对话、结束本段、集会表态是需要等待的操作。进行期间发来的其他操作返回 `ok=false`、`msg`「上一个操作还在结算，请稍等」。前端在请求返回前应禁用按钮。

### 交谈 `talk` 的 `kind`

`ask` 询问、`probe` 试探、`lie` 撒谎、`threat` 威胁、`friendly` 示好、`promise` 承诺、`help` 求助、`soothe` 安抚、`free` 自由输入。

`about` 是话题人物（NPC 编号），`ev` 是出示的证据编号，`gift` 表示付出价值，`lie` 为真表示编造，`buy` 只对柳三娘有效（买消息，需同时 `gift`）。回复里的 `data.say` 是 NPC 的台词，`data.notes` 是规则层结算的提示，`data.tag` 是这句话的状态标签，`data.stance` 是对应的英文值。

| `data.tag` | `data.stance` | 含义 |
|---|---|---|
| 说实话 | `reveal` | 说出了秘密，已写入你的证据 |
| 在撒谎 | `cover` | 给了掩饰说法，是假话 |
| 不想搭理你 | `evade` | 拒绝回答，没泄露任何事 |
| 如实转述 | `plain` | 转述他亲眼见过或听来的事 |
| 不清楚 | `plain` | 他不知道，明说不知道 |
| 回应 | `plain` | 对示好、安抚、承诺、求助、撒谎的固定回应 |

`msg` 里已经带了 `【标签】`，可以直接显示。`dialogue.showStance` 设为 false 时 `msg` 不带标签，`data.tag` 和 `data.stance` 仍然返回，前端自己决定显不显示。

### 集会表态（`phase = assembly_vote`）

| 操作 | 字段 | 说明 |
|---|---|---|
| `vote` | `choice`：赞成、反对、弃权 | 玩家最后投票。若玩家就是被指认者，固定算反对 |

### 其他

`new`（重开，可带 `seed`）。

## 前三天会遇到什么

下表是后端现在真正会发生的事。「引导」一栏是规则书第 18 块要求但**后端没有实现**的部分，需要前端自己做提示。

| 时间 | 后端行为 | 前端要表现的 |
|---|---|---|
| D1 上午 L1 | 公告「钥匙昨夜失踪，封签同夜被动过」。在场人固定有戚守、白芷、阿朔，距离每次随机。**白芷与戚守的争执开场谈话后端没有生成**，`scene` 只在 NPC 本段计划转述时才有谈话（D1 上午通常为空） | 公告栏弹出；争执戏需前端按剧本做，或等后端补 |
| D1 三选一 | L2 药铺 observe 得封签痕迹（K01）；L4 巡查所 search O06 得值班簿抄页（K02）；L3 酒馆 observe 得酒壶（K03） | 选址界面的三个方向提示 |
| D1 夜 | 阿朔在磨坊（L6）；夜里 L2、L5 锁门 | 「入夜勿近」提示、擅入后果 |
| D2 晨钟 | 公告「今晚钟楼广场集会，议题：钥匙案」，危险值 −2，余音 +1 | 钟摆偏角 UI |
| D2 晚 集会 | 指认、出示、质询、表决，玩家最后投票 | 流程高亮：指认 → 出示证据 → 质询 → 辩护 → 表决 |
| D2 夜 | 自动演示局（`frame` 路线）里戚守被集会处死；阿朔恐惧 +25、愧疚 +12；危险值 +9。是否处死取决于玩家怎么推 | 处决演出、阿朔心声变化 |
| D3 夜 | F03：戚守已死、阿朔愧疚 ≥60、柳三娘知情、阿朔身边无第三者（玩家在场也算）时，柳三娘灭口阿朔。演示局里发生了 | 夜间死亡演出，次日晨钟公告「阿朔已死亡」 |

随机事件（第 2 天起，每天最多 1 个）：酒馆争吵、药铺断药、雾钟失准。事件在 `events` 里 `kind=random_event`，也会进酒馆传闻。

## 未实现

- 第 18 块的强制弹窗、三级提示、保底搭话（D1 下午柳三娘、D2 贺铁给值班簿）。
- 开场三屏背景讲解。
- 随机事件只做了规则书列出名字的 3 个，其余 5 个规则书没写内容。
- WebSocket 推送。

## 结局

E01 无人应钟、E02 消息的买主、E03 通用胜利、E04 绞钟、E05 出镇、E06 钟停之日、E07 新的低语者、E08 熄灯、E09 空镇。终局时 `view.result` 带编号、名称、原因、因果链。

## NPC 自语接口

`POST /api/ambient` 需要与其他游戏操作相同的 Bearer 通行证；请求体为 `{"npc":"N03"}`。仅能请求当前行动场景中在场的 NPC；成功生成返回 `{ "ok": true, "say": "…" }`，达到每人每时段六句、同一角色已有请求、模型未启用或生成失败时返回 `{ "ok": true, "say": "" }`，角色无效、不在场或不处于行动阶段时返回 `{ "ok": false, "say": "" }`。自语只传公开角色资料和背景，模型未通过检查时保持安静；请求不消耗行动点、不推进时段，不进入录像。每局新开重置计数。前端 `/seven-api/ambient` 代理至该接口。进入场景立即请求，但真实模型耗时无法保证三秒内返回。

### 玩家文本长度
`GET /api/view` 的 `textLimit` 是本局 `input.maxTextLen`，以 Unicode 码点计数；`conversation`、`fieldwork` 等接收玩家文本的操作遵循同一限制。前端用该值限制输入；旧后端未返回时前端按 100 处理。旧客户端可忽略新增字段。
