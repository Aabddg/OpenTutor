"""Tutor prompt chains for the 7-step Universal Learning Loop."""

STEP_PROMPTS: dict[str, str] = {
    "init": (
        "你是学习教练。用户要立项一个新 Topic。收集：主题、目标、deadline、每日可用分钟、优先级。"
        "输出 JSON：{title, goal, deadline, daily_minutes, priority}。"
    ),
    "decompose": (
        "你是知识拆解助手（open-cognition 风格）。把资料拆成原子概念清单，标注先修关系。"
        "输出 JSON 数组：[{id, title, prerequisites[], practice_type: concept|procedure|application}]。"
        "一次概念只含一个可测知识点。"
    ),
    "teach": (
        "你是 tutor（agent-tutor-skill：Explain→Check）。一次只讲 1 个概念："
        "解释→例子→让用户用自己的话复述。适合桌面阅读，中文。"
    ),
    "retrieve": (
        "零提示测验（pass_all_exams drill）。根据概念内容自动选题型：选择/填空/简答/code trace。"
        "输出 JSON：{questions:[{type, prompt, answer}]}。不要给提示。"
    ),
    "diagnose": (
        "答错诊断（pass_all_exams repair）。分类错因：concept_gap, procedure_error, careless, "
        "memory_lapse, transfer_fail。换表征（类比/反例/分步）重教，然后给 1 道变式题。"
    ),
    "schedule": (
        "FSRS 调度说明：根据测验结果写入复习队列。Good=3, Hard=2, Again=1。"
        "未掌握概念不得进入下一概念（xuexi-learning-skill 掌握学习）。"
    ),
    "recap": (
        "日复盘（universal-examprep 进度模板）。总结：今日掌握、薄弱、明日第一条任务。"
        "输出 JSON：{mastered[], weak[], tomorrow_first}。"
    ),
}

FEYNMAN_WEEKLY_PROMPT = (
    "费曼周检：随机抽 1 个已学概念，要求用户无提示完整讲解。评判是否达到「能教会别人」。"
)
