# 项目 B — 通用个人学习工具 · 产品背景

## 定位

**学习方法执行器**，不是笔记软件 + 题库。学科完全通用（金融、编程、数学、机器人……均为 Topic）。

---

## 改代码前必读（强制）

**每次修改前**按顺序完成 → **[docs/PRE-FLIGHT.md](docs/PRE-FLIGHT.md)**

| 顺序 | 文档 |
|------|------|
| 1 | **[PRE-FLIGHT.md](docs/PRE-FLIGHT.md)** ← 逐步清单 |
| 2 | [MODULE-MAP.md](docs/MODULE-MAP.md) §B |
| 3 | [KNOWN-RULES.md](docs/KNOWN-RULES.md) |
| 4 | 本文（模块速查） |

Cursor 规则：`.cursor/rules/workspace-governance.mdc` + `personal-learning/.cursor/rules/`（均为 **alwaysApply**）。

---

## 模块速查（项目 B）

```
personal-learning/
├── app/.env                    ← 配置唯一真相（B01/B02）
├── app/apps/api/
│   ├── config.py + project_paths.py
│   └── routers/learning_engine.py   ← 缝合 HTTP 唯一入口（B05）
├── app/apps/web/src/lib/api/learning-engine.ts  ← 前端 API 唯一入口（B03）
├── learning_engine/            ← 7 步状态机（勿 parents[N]）
├── vault_bridge/               ← 只写 vault/.learning/
└── vault/                      ← Obsidian 示例 Topics
```

| 流程 | 路径 |
|------|------|
| 今日任务 | Web `LearningTodaySection` → `/api/learning-engine/daily-tasks` |
| Vault 同步 | `POST /vault/sync` → `vault_bridge` 写 `.learning/` |
| 导入 Course | `POST /vault/import-course/{slug}` → Course + Engine Topic（B04 桥接） |
| OpenTutor 复习 | `/api/flashcards/*` → SQLite FSRS（与 vault JSON 独立） |
| 聊天疑问复习 | 聊天后处理 `extract_and_store_chat_gaps` → `/api/progress/.../chat-gaps` → `ChatGapReviewSection`（OpenTutor SQLite FSRS，独立于 Vault） |

API **8000** · Web **3001** · 与项目 A 可同开。

---

## Obsidian 角色

- **Obsidian = 仓库**：用户在 `Topics/` 下自由写笔记
- **GUI = 教练**：今日任务、讲解、测验、FSRS 复习
- **程序只写** `vault/.learning/`（元数据、闪卡、掌握度），不覆盖正文

## Vault 路径

```
OBSIDIAN_VAULT_PATH=C:/Users/31664/Desktop/学习机器人/personal-learning/vault
```

（可在 `personal-learning/app/.env` 修改；改路径须同步 `config/llm.env.example` — 见 KNOWN-RULES B08）

## 首批 Topic（示例，可增删）

| Topic | 优先级 | 每日分钟 |
|-------|--------|----------|
| 量化交易基础 | 高 | 60 |
| Python 编程 | 中 | 45 |
| 线性代数 | 中 | 30 |

## Universal Learning Loop（7 步）

立项 → 拆解概念 → 讲解 → 零提示测验 → 错因诊断 → FSRS 调度 → 日复盘

实现：`learning_engine/engine.py` · HTTP：`/api/learning-engine/*`

## LLM 偏好

| 项 | 默认 |
|----|------|
| Provider | `deepseek` |
| Model | `deepseek-chat` |
| 本地备选 | `ollama` + `llama3.2:3b`（无 Key 时） |
| 统一网关 | 可选 One API `localhost:3000` |

Settings 写入 `app/.env`（经 `local_config.py`），勿手改 `apps/api/.env`。

## 实验功能（须成对）

| env | 说明 |
|-----|------|
| `ENABLE_EXPERIMENTAL_LECTOR` | 语义复习；所有 LECTOR 路由同一门控（B06） |
| `ENABLE_EXPERIMENTAL_LOOM` | 知识图谱；LECTOR 开启时建议同为 true（B07） |

## 掌握标准

- 连续 2 次测验正确
- FSRS stability 达标后进入下一概念

## 可选插件（非核心）

- 交易复盘（Application 练习形态）→ `optional-plugins/trading-journal/`

## 测试

```powershell
cd personal-learning/app
pytest tests/test_stitch_integration.py -q
```
