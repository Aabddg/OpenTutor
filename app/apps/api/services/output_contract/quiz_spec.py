"""Quiz output specification — per-type schema rules (inspired by Zod-style contracts)."""

QUIZ_OUTPUT_TYPE_SPEC = """
## 题目类型输出规范（必须严格遵守）

所有面向学习者的文本（题干、选项、解析、元数据）一律使用简体中文。
代码、公式、变量名、原文引用可保留原语言。

### mc — 单选题
- question: 完整题干，以问号或句号结尾
- options: 必须且仅有 4 个选项，键名固定为 "A","B","C","D"
- options 内容互斥、长度相近，干扰项合理
- correct_answer: 必须是 "A"|"B"|"C"|"D" 之一
- options: 不得为 null

### tf — 判断题
- question: 一个可判真伪的陈述句
- options: 必须为 null（前端渲染「正确/错误」按钮）
- correct_answer: 必须是 "True" 或 "False"（字符串）

### fill_blank — 填空题
- question: 必须包含空白占位符 "_____"（至少一处）
- options: 必须为 null
- correct_answer: 填空的唯一标准答案（简短，1–30 字）
- 数值/专有名词类事实优先用 mc；只有短答案才用 fill_blank

### short_answer — 简答题
- question: 以「请简要说明…」「解释…」「比较…」等引导
- options: 必须为 null
- correct_answer: 参考答案要点（2–4 句）
- explanation: 评分依据与关键得分点

### select_all — 多选题
- options: 至少 4 个选项，键名 "A"–"D"（可更多）
- correct_answer: 多个正确选项标签，逗号分隔，如 "A,C,D"
- 至少 2 个正确选项

### matching — 配对题
- question: 说明配对任务
- options: 至少 2 对，格式 {"1": "左侧项", "A": "右侧项", ...}
- correct_answer: 配对关系，如 "1-A,2-B"

### free_response — 开放作答
- question: 需要综合论述的问题
- options: null
- correct_answer: 参考答案大纲或要点列表

### coding — 编程题
- question: 明确的编程任务描述
- options: null
- correct_answer: 参考实现代码
- explanation: 关键思路与常见错误

### 通用元数据 problem_metadata
- core_concept: 中文，3 字以上
- bloom_level: remember|understand|apply|analyze|evaluate|create
- skill_focus: 中文能力描述（如「概念辨析」「公式应用」）
- layer_justification: 中文，说明难度层级理由
- source_section: 中文章节名
- source_evidence: 从检索证据摘录的原句或短语（≤200 字），证明题目有据可依
- potential_traps: 中文常见误区列表（可为空数组）
"""

QUIZ_REPAIR_RULES = """
修复规则：
- 仅修复下方列出的校验错误，不要改变考查知识点
- 所有用户可见字段改为简体中文
- mc: 补全恰好 4 个选项 A–D，correct_answer 对应其一
- tf: correct_answer 为 True 或 False，options 为 null
- fill_blank: 题干含 "_____"，options 为 null
- short_answer / free_response / coding: options 为 null，correct_answer 非空
- explanation 至少 6 个字符，用中文解释为何正确
- 只输出一个 JSON 对象，不要附加说明
"""
