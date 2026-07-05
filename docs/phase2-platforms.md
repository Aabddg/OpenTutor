# Phase 2 — 平台扩展（可选）

## 项目 A：uni-app 微信小程序壳

**推荐底座**：[qijun1900/MiaowTest](https://github.com/qijun1900/MiaowTest)

| 步骤 | 说明 |
|------|------|
| 1 | 保持现有 FastAPI 后端（`gaokao-prep/app/backend`） |
| 2 | Fork MiaowTest，将 API base 指向同一后端 |
| 3 | 微信云托管或自建 HTTPS 域名 + 用户协议/AI 免责声明 |
| 4 | 复用 `stitched-prompts/`，无需改 Prompt 逻辑 |

**不在 Phase 1 做**：审核、域名备案、内容安全过滤需单独排期。

## 项目 B：Tauri 桌面打包

**目标**：OpenTutor Web UI + 本地 API 单 exe。

| 步骤 | 说明 |
|------|------|
| 1 | `npm create tauri-app` 或 Tauri v2 嵌入 `personal-learning/app` 前端 build |
| 2 | sidecar 启动 `uvicorn`（`apps/api`） |
| 3 | 默认 `OBSIDIAN_VAULT_PATH` 指向用户文档目录 |
| 4 | 打包时包含 `learning_engine/`、`vault_bridge/` |

参考：[Tauri sidecar](https://tauri.app/develop/sidecar/)

## 当前状态

Phase 1 已完成 PWA（A）与桌面 Web GUI（B）。本文档仅作路线图，无强制实现 deadline。
