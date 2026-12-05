
# 沉钟镇

**沉钟镇**是一款以煤镇、问诊、口耳传播和证词质询为核心的叙事交互游戏。玩家以走方郎中的身份进入小镇，自己说出或选择沉默的一句话，可能在几天后以变形的方式从别人嘴里传回来。

> 核心体验：认出自己的原话，发现它的意思和后果已经不再由自己控制。

## 项目状态

| 项目 | 当前状态 |
|---|---|
| 游戏方向 | Web 叙事交互游戏 |
| 技术栈 | 已确定 Web；具体框架、构建工具和部署方案尚未锁定 |
| 原案 | 七天、六名主要角色 |
| 可玩样机 | 独立离线 HTML，覆盖第 4–6 日抚恤金线、8 种选择组合 |
| 样机实时 AI | 未接入；当前为固定规则和固定台词 |
| 本仓库 | 当前先建立项目文档和 AI 协作规范；样机源文件尚未导入 |

**重要：** 原案、已实现样机、建议方案必须分开描述。不要把计划中的功能写成已经实现，也不要把独立样机误认为团队正式工程。

## 从哪里开始读

1. [AGENTS.md](AGENTS.md)：所有 AI Agent 的项目总规则。
2. [项目总览](docs/PROJECT_OVERVIEW.md)：快速理解游戏和当前状态。
3. [游戏设计](docs/GAME_DESIGN.md)：核心循环、玩法切片、事实与证词边界。
4. [剧情与角色](docs/STORY.md)：七日原案、六名角色、待定剧情。
5. [美术与声音规范](docs/ART_GUIDE.md)：场景、构图、色彩、声音与可访问性。
6. [开发规范](docs/DEVELOPMENT.md)：程序与模型的职责边界、测试要求。
7. [AI 协作流程](docs/AI_WORKFLOW.md)：分支、任务卡、Pull Request 和多 Agent 分工。

## 仓库结构

```text
.
├── AGENTS.md
├── CLAUDE.md
├── README.md
├── docs/
│   ├── PROJECT_OVERVIEW.md
│   ├── GAME_DESIGN.md
│   ├── STORY.md
│   ├── ART_GUIDE.md
│   ├── DEVELOPMENT.md
│   ├── AI_WORKFLOW.md
│   ├── 交互游戏设计流程.md
│   ├── 亮点案例集.md
│   └── 资料库.md
└── .github/
    ├── copilot-instructions.md
    └── pull_request_template.md
```

## 协作方式

- 私有仓库通过 GitHub Collaborators 邀请团队成员。
- 每个成员使用自己的 GitHub 账号连接 Codex、Claude Code 或其他开发 Agent。
- 每项任务使用独立分支；通过 Pull Request 审核后再合并到 main。
- 不共享个人账号、API Key、访问令牌或本地密钥。
- AI 可以协助实现、测试和审查；项目规则和合并决定由人负责。

详见 [AI 协作流程](docs/AI_WORKFLOW.md)。

## 当前限制

本仓库还没有导入可玩 HTML 样机，也没有确定 React、Vue、Svelte 等具体框架。首次接入代码前，先确认团队正式工程的来源和技术决策；不要仅凭“Web 项目”自行创建一套新工程并覆盖既有成果。
