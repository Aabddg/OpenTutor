const DEMO_CONTENT_TITLE_KEYS: Record<string, string> = {
  "Variables & Data Types": "demoContent.variablesDataTypes",
  "Control Flow": "demoContent.controlFlow",
  "Functions": "demoContent.functions",
  "变量与数据类型": "demoContent.variablesDataTypes",
  "控制流": "demoContent.controlFlow",
  "函数": "demoContent.functions",
};

export function getLocalizedContentNodeTitle(
  title: string | undefined | null,
  t: (key: string) => string,
): string {
  const trimmed = title?.trim();
  if (!trimmed) {
    return t("notes.untitledSection");
  }

  const key = DEMO_CONTENT_TITLE_KEYS[trimmed];
  if (key) {
    const translated = t(key);
    if (translated !== key) return translated;
  }

  return trimmed;
}

export function getLocalizedCourseName(
  name: string | undefined | null,
  t: (key: string) => string,
): string {
  const trimmed = name?.trim();
  if (!trimmed) return trimmed ?? "";

  if (trimmed === "Python Basics · Quick Start" || trimmed === "Python Basics \u00b7 Quick Start") {
    const translated = t("demoContent.courseName");
    if (translated !== "demoContent.courseName") return translated;
  }

  return trimmed;
}
