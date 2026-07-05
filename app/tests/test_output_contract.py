from services.output_contract.flashcard_contract import normalize_flashcard_batch
from services.practice.annotation import normalize_problem_annotation, validate_question_payload


def test_normalize_flashcard_batch_dedupes_and_validates():
    cards, discarded = normalize_flashcard_batch([
        {"front": "什么是 FSRS？", "back": "一种间隔重复算法", "difficulty": "medium"},
        {"front": "什么是 FSRS？", "back": "重复条目", "difficulty": "easy"},
        {"front": "x", "back": "y"},
        {"question": "别名问题", "answer": "别名答案", "difficulty": "困难"},
    ])
    assert len(cards) == 2
    assert discarded == 2
    assert cards[1]["difficulty"] == "hard"


def test_coerce_question_type_aliases():
    normalized = normalize_problem_annotation(
        {
            "question_type": "multiple_choice",
            "question": "以下哪项是正确的？",
            "options": {"A": "一", "B": "二", "C": "三", "D": "四"},
            "correct_answer": "A",
            "explanation": "选项 A 符合材料中的定义。",
            "problem_metadata": {"core_concept": "基础概念"},
        },
        title="测试章节",
    )
    assert normalized["question_type"] == "mc"
    assert set(normalized["options"]) == {"A", "B", "C", "D"}


def test_tf_accepts_chinese_answer_and_clears_options():
    normalized = normalize_problem_annotation(
        {
            "question_type": "tf",
            "question": "Python 是一种编译型语言。",
            "options": {"A": "对", "B": "错"},
            "correct_answer": "错误",
            "explanation": "Python 是解释型语言，不是编译型语言。",
            "problem_metadata": {"core_concept": "Python 语言特性"},
        },
        title="Python 基础",
    )
    assert normalized["options"] is None
    assert normalized["correct_answer"] == "False"


def test_fill_blank_validation_requires_blank_marker():
    validation = validate_question_payload(
        {
            "question_type": "fill_blank",
            "question": "没有占位符的题干",
            "correct_answer": "答案",
            "explanation": "自动注入空白后应通过校验。",
            "problem_metadata": {"core_concept": "测试概念"},
        },
        title="测试",
    )
    assert validation.is_valid is True
    assert "_____" in validation.question["question"]
