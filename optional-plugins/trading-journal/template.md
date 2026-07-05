# Application 练习形态 — 交易复盘（可选插件）

来源思路：tradicted-journal / journedge（结构化复盘，非核心架构）。

## 何时启用

Topic 的 `practice_type` 为 `application` 且标签含 `trading` 时，测验可切换为此模板。

## 复盘字段

| 字段 | 说明 |
|------|------|
| date | 交易日期 |
| symbol | 标的 |
| direction | long / short |
| entry_reason | 入场逻辑（计划内/冲动） |
| exit_reason | 出场原因 |
| pnl | 盈亏 |
| emotion_tag | 情绪：calm / fomo / fear / revenge |
| rule_violation | 是否违反交易规则 |
| lesson | 一句话教训 |

## Obsidian 输出路径

`Topics/量化交易基础/TradingJournal/YYYY-MM-DD-{symbol}.md`

## 程序集成

Learning Engine 在 `retrieve` 步骤可要求用户按此模板填写；掌握度仍走 FSRS，不单独维护交易模块 UI。
