"""Built-in demo course for first-time experience.

Seeds a small Python basics course (Chinese UI copy) with pre-generated
content, flashcards, and quiz questions.
"""

from __future__ import annotations

import uuid
import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from models.course import Course
from models.content import CourseContentTree
from models.practice import PracticeProblem
from models.generated_asset import GeneratedAsset
from models.user import User

logger = logging.getLogger(__name__)

DEMO_COURSE_NAME = "Python 基础 · 快速入门"
DEMO_COURSE_NAME_LEGACY = "Python Basics \u00b7 Quick Start"
DEMO_COURSE_NAMES = (DEMO_COURSE_NAME, DEMO_COURSE_NAME_LEGACY, "Python Basics · Quick Start")
DEMO_CONTENT_VERSION = 3

DEMO_COURSE_DESCRIPTION = (
    "快速体验 OpenTutor 核心功能的演示课程。"
    "试试与 AI 导师聊天、复习闪卡、完成测验！"
)

DEMO_FLASHCARD_TITLE = "Python 基础闪卡"

# ---------------------------------------------------------------------------
# Content tree: 3 sections
# ---------------------------------------------------------------------------
_CONTENT_TREE = [
    {
        "title": "变量与数据类型",
        "level": 1,
        "order": 0,
        "content": (
            "## Python 中的变量\n\n"
            "Python 通过赋值创建变量，无需显式声明类型。\n\n"
            "```python\nname = \"Alice\"    # str\n"
            "age = 25           # int\n"
            "height = 1.75      # float\n"
            "is_student = True  # bool\n```\n\n"
            "### 常见数据类型\n\n"
            "| 类型 | 示例 | 可变 |\n"
            "|------|------|------|\n"
            "| `int` | `42` | 否 |\n"
            "| `float` | `3.14` | 否 |\n"
            "| `str` | `\"hello\"` | 否 |\n"
            "| `bool` | `True` | 否 |\n"
            "| `list` | `[1, 2, 3]` | 是 |\n"
            "| `dict` | `{\"a\": 1}` | 是 |\n"
            "| `tuple` | `(1, 2)` | 否 |\n"
            "| `set` | `{1, 2, 3}` | 是 |\n\n"
            "### 类型转换\n\n"
            "```python\nint(\"42\")     # str -> int\n"
            "str(42)       # int -> str\n"
            "float(\"3.14\")  # str -> float\n```"
        ),
    },
    {
        "title": "控制流",
        "level": 1,
        "order": 1,
        "content": (
            "## 条件语句\n\n"
            "```python\nif score >= 90:\n"
            "    grade = \"A\"\n"
            "elif score >= 80:\n"
            "    grade = \"B\"\n"
            "else:\n"
            "    grade = \"C\"\n```\n\n"
            "## 循环\n\n"
            "### for 循环\n"
            "```python\nfor i in range(5):\n"
            "    print(i)  # 0, 1, 2, 3, 4\n\n"
            "for name in [\"Alice\", \"Bob\"]:\n"
            "    print(f\"Hello, {name}!\")\n```\n\n"
            "### while 循环\n"
            "```python\ncount = 0\n"
            "while count < 3:\n"
            "    print(count)\n"
            "    count += 1\n```\n\n"
            "### 循环控制\n"
            "- `break` — 立即退出循环\n"
            "- `continue` — 跳过本次迭代\n"
            "- `pass` — 占位，不执行任何操作"
        ),
    },
    {
        "title": "函数",
        "level": 1,
        "order": 2,
        "content": (
            "## 定义函数\n\n"
            "```python\ndef greet(name: str) -> str:\n"
            "    \"\"\"返回问候语。\"\"\"\n"
            "    return f\"Hello, {name}!\"\n\n"
            "print(greet(\"Alice\"))  # Hello, Alice!\n```\n\n"
            "## 默认参数与关键字参数\n\n"
            "```python\ndef power(base, exp=2):\n"
            "    return base ** exp\n\n"
            "power(3)              # 9（默认 exp=2）\n"
            "power(2, 10)          # 1024\n"
            "power(exp=3, base=2)  # 8（关键字参数）\n```\n\n"
            "## Lambda 函数\n\n"
            "```python\nsquare = lambda x: x ** 2\n"
            "print(square(5))  # 25\n\n"
            "# 常与 map/filter 配合：\n"
            "nums = [1, 2, 3, 4, 5]\n"
            "evens = list(filter(lambda x: x % 2 == 0, nums))  # [2, 4]\n```\n\n"
            "## 作用域\n"
            "- **局部**：函数内部定义\n"
            "- **全局**：模块顶层定义\n"
            "- 在函数内修改全局变量需使用 `global` 关键字"
        ),
    },
]

_QUIZ_QUESTIONS = [
    {
        "question": "下列哪一个是合法的 Python 变量名？",
        "options": {"A": "2name", "B": "_name", "C": "my-name", "D": "class"},
        "correct": "B",
        "explanation": "_name 合法。变量名可以字母或下划线开头。2name 以数字开头，my-name 含连字符，class 是保留字。",
        "knowledge_points": ["variables"],
    },
    {
        "question": "`type(3.14)` 的输出是什么？",
        "options": {"A": "<class 'int'>", "B": "<class 'float'>", "C": "<class 'str'>", "D": "<class 'decimal'>"},
        "correct": "B",
        "explanation": "3.14 是浮点数，因此 type() 返回 <class 'float'>。",
        "knowledge_points": ["data_types"],
    },
    {
        "question": "`list('abc')` 返回什么？",
        "options": {"A": "['abc']", "B": "['a', 'b', 'c']", "C": "[97, 98, 99]", "D": "报错"},
        "correct": "B",
        "explanation": "对字符串使用 list() 会逐字符迭代，得到 ['a', 'b', 'c']。",
        "knowledge_points": ["data_types", "type_conversion"],
    },
    {
        "question": "`range(2, 8, 2)` 的输出是什么？",
        "options": {"A": "[2, 4, 6]", "B": "[2, 4, 6, 8]", "C": "[2, 3, 4, 5, 6, 7]", "D": "[2, 8]"},
        "correct": "A",
        "explanation": "range(start, stop, step) 从 start 开始、在 stop 之前结束。range(2, 8, 2) 得到 2, 4, 6。",
        "knowledge_points": ["loops", "range"],
    },
    {
        "question": "哪个关键字会立即退出循环？",
        "options": {"A": "continue", "B": "pass", "C": "break", "D": "return"},
        "correct": "C",
        "explanation": "break 退出循环；continue 进入下一次迭代；pass 不做任何事；return 退出函数。",
        "knowledge_points": ["loops", "control_flow"],
    },
    {
        "question": "`bool('')` 的值是什么？",
        "options": {"A": "True", "B": "False", "C": "None", "D": "报错"},
        "correct": "B",
        "explanation": "空字符串在 Python 中为假值，bool('') 为 False；非空字符串为真值。",
        "knowledge_points": ["data_types", "bool"],
    },
    {
        "question": "在 `def power(base, exp=2)` 中，`exp` 的默认值是多少？",
        "options": {"A": "0", "B": "1", "C": "2", "D": "None"},
        "correct": "C",
        "explanation": "函数定义中已将 exp 的默认值显式设为 2。",
        "knowledge_points": ["functions", "default_arguments"],
    },
    {
        "question": "`lambda x: x * 2` 创建的是什么？",
        "options": {
            "A": "一个类",
            "B": "一个将输入翻倍的匿名函数",
            "C": "名为 x 的变量",
            "D": "一个循环",
        },
        "correct": "B",
        "explanation": "lambda 创建匿名函数，此例接收 x 并返回 x * 2。",
        "knowledge_points": ["functions", "lambda"],
    },
]

_FLASHCARDS = [
    {"front": "Python 中如何声明变量？", "back": "直接赋值：`x = 10`，无需声明类型。"},
    {"front": "list 和 tuple 的区别是什么？", "back": "list 可变（`[]`），tuple 不可变（`()`），二者都是有序序列。"},
    {"front": "如何将字符串转为整数？", "back": "`int('42')` 返回 `42`；若字符串不是合法整数会抛出 ValueError。"},
    {"front": "`range(5)` 生成什么？", "back": "序列 `0, 1, 2, 3, 4`，从 0 开始、在 5 之前结束。"},
    {"front": "`break` 和 `continue` 的区别？", "back": "`break` 完全退出循环；`continue` 跳过本次迭代剩余部分，进入下一次。"},
    {"front": "如何定义带默认参数的函数？", "back": "`def greet(name='World'):` — 不传参时 name 默认为 `'World'`。"},
    {"front": "Python 中有哪些假值（falsy）？", "back": "`False`、`0`、`0.0`、`''`、`[]`、`{}`、`()`、`set()`、`None`。"},
    {"front": "什么是 lambda 函数？", "back": "单表达式匿名函数，如 `lambda x: x + 1`，常与 `map()`、`filter()`、`sorted()` 配合。"},
    {"front": "如何访问字典的值？", "back": "`d['key']` 或 `d.get('key', default)`，`.get()` 可避免 KeyError。"},
    {"front": "Python 中的 set 是什么？", "back": "元素唯一、无序的集合 `{1, 2, 3}`，支持并集、交集、差集等运算。"},
]


def _practice_flashcards() -> list[dict]:
    """Flashcards with FSRS metadata for /flashcards/due practice UI."""
    cards: list[dict] = []
    for item in _FLASHCARDS:
        cards.append(
            {
                "front": item["front"],
                "back": item["back"],
                "id": str(uuid.uuid5(uuid.NAMESPACE_OID, f"demo-practice:{item['front']}")),
                "fsrs": {
                    "difficulty": 5.0,
                    "stability": 0.0,
                    "reps": 0,
                    "lapses": 0,
                    "state": "new",
                    "due": None,
                },
            }
        )
    return cards


async def _sync_demo_practice_flashcards(
    db: AsyncSession,
    course: Course,
    user_id: uuid.UUID,
) -> None:
    """Ensure demo course uses Chinese flashcards in the practice flashcards pipeline."""
    practice_cards = _practice_flashcards()
    result = await db.execute(
        select(GeneratedAsset).where(
            GeneratedAsset.course_id == course.id,
            GeneratedAsset.asset_type.in_(["flashcards", "flashcard"]),
        )
    )
    assets = list(result.scalars().all())
    demo_batch: GeneratedAsset | None = None

    for asset in assets:
        metadata = asset.metadata_ or {}
        if asset.asset_type == "flashcards" and metadata.get("is_demo"):
            demo_batch = asset
            continue
        if metadata.get("is_demo") or metadata.get("auto_generated"):
            await db.delete(asset)

    if demo_batch is None:
        db.add(
            GeneratedAsset(
                user_id=user_id,
                course_id=course.id,
                asset_type="flashcards",
                title=DEMO_FLASHCARD_TITLE,
                content={"cards": practice_cards},
                metadata_={"is_demo": True, "card_count": len(practice_cards)},
                batch_id=uuid.uuid4(),
            )
        )
    else:
        demo_batch.title = DEMO_FLASHCARD_TITLE
        demo_batch.content = {"cards": practice_cards}
        demo_batch.metadata_ = {
            **(demo_batch.metadata_ or {}),
            "is_demo": True,
            "card_count": len(practice_cards),
        }


async def find_demo_course(db: AsyncSession) -> Course | None:
    for name in DEMO_COURSE_NAMES:
        result = await db.execute(select(Course).where(Course.name == name))
        course = result.scalar_one_or_none()
        if course:
            return course

    result = await db.execute(select(Course))
    for course in result.scalars():
        metadata = course.metadata_ or {}
        if metadata.get("is_demo"):
            return course
    return None


async def _ensure_local_user(db: AsyncSession) -> User:
    result = await db.execute(select(User).limit(1))
    user = result.scalar_one_or_none()
    if user:
        return user
    user = User(name="Local User")
    db.add(user)
    await db.flush()
    return user


async def _apply_demo_content(db: AsyncSession, course: Course, user_id: uuid.UUID) -> None:
    course.name = DEMO_COURSE_NAME
    course.description = DEMO_COURSE_DESCRIPTION
    metadata = dict(course.metadata_ or {})
    metadata.update({"is_demo": True, "source": "builtin", "demo_content_version": DEMO_CONTENT_VERSION})
    course.metadata_ = metadata

    result = await db.execute(
        select(CourseContentTree)
        .where(CourseContentTree.course_id == course.id)
        .order_by(CourseContentTree.order_index)
    )
    nodes = list(result.scalars().all())

    if len(nodes) != len(_CONTENT_TREE):
        for node in nodes:
            await db.delete(node)
        await db.flush()
        nodes = []

    if not nodes:
        for node_data in _CONTENT_TREE:
            db.add(
                CourseContentTree(
                    course_id=course.id,
                    title=node_data["title"],
                    content=node_data["content"],
                    level=node_data["level"],
                    order_index=node_data["order"],
                    source_type="manual",
                    metadata_={"is_demo": True},
                )
            )
    else:
        for node, node_data in zip(nodes, _CONTENT_TREE):
            node.title = node_data["title"]
            node.content = node_data["content"]
            node.level = node_data["level"]
            node.order_index = node_data["order"]
            node.metadata_ = {**(node.metadata_ or {}), "is_demo": True}

    result = await db.execute(
        select(PracticeProblem)
        .where(PracticeProblem.course_id == course.id)
        .order_by(PracticeProblem.order_index)
    )
    problems = list(result.scalars().all())
    batch_id = problems[0].source_batch_id if problems else uuid.uuid4()

    if len(problems) != len(_QUIZ_QUESTIONS):
        for problem in problems:
            await db.delete(problem)
        await db.flush()
        problems = []

    if not problems:
        for i, q in enumerate(_QUIZ_QUESTIONS):
            db.add(
                PracticeProblem(
                    course_id=course.id,
                    question_type="mc",
                    question=q["question"],
                    options=q["options"],
                    correct_answer=q["correct"],
                    explanation=q["explanation"],
                    order_index=i,
                    knowledge_points=q["knowledge_points"],
                    source="extracted",
                    source_batch_id=batch_id,
                )
            )
    else:
        for problem, q in zip(problems, _QUIZ_QUESTIONS):
            problem.question = q["question"]
            problem.options = q["options"]
            problem.correct_answer = q["correct"]
            problem.explanation = q["explanation"]
            problem.knowledge_points = q["knowledge_points"]

    await _sync_demo_practice_flashcards(db, course, user_id)

    await db.flush()


async def seed_demo_course(db: AsyncSession) -> bool:
    """Create or refresh the demo course. Returns True if newly created."""
    user = await _ensure_local_user(db)
    existing = await find_demo_course(db)

    if existing:
        current_version = (existing.metadata_ or {}).get("demo_content_version")
        if current_version == DEMO_CONTENT_VERSION and existing.name == DEMO_COURSE_NAME:
            return False
        await _apply_demo_content(db, existing, user.id)
        logger.info("Refreshed demo course '%s' (v%s)", DEMO_COURSE_NAME, DEMO_CONTENT_VERSION)
        return False

    course = Course(
        name=DEMO_COURSE_NAME,
        description=DEMO_COURSE_DESCRIPTION,
        user_id=user.id,
        active_scene="study_session",
        metadata_={"is_demo": True, "source": "builtin", "demo_content_version": DEMO_CONTENT_VERSION},
    )
    db.add(course)
    await db.flush()
    await _apply_demo_content(db, course, user.id)
    logger.info(
        "Seeded demo course '%s' with %d content nodes, %d quiz questions, %d flashcards",
        DEMO_COURSE_NAME,
        len(_CONTENT_TREE),
        len(_QUIZ_QUESTIONS),
        len(_FLASHCARDS),
    )
    return True
