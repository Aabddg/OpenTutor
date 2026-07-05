# 项目 B — 通用学习工具（OpenTutor 缝合版）

基于 [OpenTutor](https://github.com/zijinz456/OpenTutor)，缝合 **Universal Learning Loop** 与 **Obsidian Vault Bridge**。

## 目录

```
personal-learning/
├── app/                  # OpenTutor 源码（唯一 .env：app/.env）
├── learning_engine/      # 7 步学习循环
├── vault_bridge/         # Obsidian 读写 + FSRS 队列
├── vault/                # 示例 Vault（可替换路径）
├── optional-plugins/     # 交易复盘等 Application 形态
└── config/llm.env.example
```

## 配置

```powershell
cd app
copy .env.example .env
# 合并 config/llm.env.example 中的 DeepSeek 与 Vault 路径
```

关键环境变量（写入 `app/.env`）：

```env
LLM_PROVIDER=deepseek
LLM_MODEL=deepseek-chat
DEEPSEEK_API_KEY=sk-...
OBSIDIAN_VAULT_PATH=C:/Users/31664/Desktop/学习机器人/personal-learning/vault
DATABASE_URL=sqlite+aiosqlite:///./data/opentutor.db
```

`DATABASE_URL` 中的相对路径会解析为 `app/data/` 下的绝对路径。Settings UI 保存的配置也写入 `app/.env`。

## 本地运行

```powershell
cd app
.\scripts\quickstart.ps1
```

或手动：

```powershell
cd app/apps/api
pip install -r requirements-core.txt
$env:LOCAL_ENV_FILE = (Resolve-Path ..\..\.env).Path
python -m uvicorn main:app --host 127.0.0.1 --port 8000

cd app/apps/web
npm install
npm run dev
```

API 默认 `http://localhost:8000`；Web 默认 `http://localhost:3001`。

首页 **「今日学习」** 卡片调用 Learning Engine；Vault Topic 可 **导入为 OpenTutor 学习空间**（双轨同步）。

## Learning Engine API

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/learning-engine/daily-tasks` | 今日任务（复习 + 继续学） |
| POST | `/api/learning-engine/vault/sync` | 扫描 Obsidian Topics → `.learning/` |
| POST | `/api/learning-engine/vault/import-course/{slug}` | Vault Topic → OpenTutor Course |
| POST | `/api/learning-engine/topics` | 创建 Topic |
| GET | `/api/learning-engine/loop-steps` | 7 步循环与 Prompt |

## Vault 约定

- 笔记：`vault/Topics/<Topic名>/*.md`
- 程序写入：`vault/.learning/`（topics.json, concepts/, cards/）
- 默认路径：`personal-learning/vault`（见 `OBSIDIAN_VAULT_PATH`）

## Docker

`app/docker-compose.yml` 已挂载 `learning_engine/`、`vault_bridge/`、`vault/`，并设置 `PERSONAL_LEARNING_ROOT=/personal-learning`。

## 可选 LLM 网关

工作区根目录 `docker-compose.llm-gateway.yml`；或 `USE_LITELLM=true` 见 `.env.example`。
