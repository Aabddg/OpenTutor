export interface GeneratedQuizDraft {
  rawContent: string;
  questionCount: number;
}

export interface GeneratedQuizDetectionResult {
  draft: GeneratedQuizDraft | null;
  error: string | null;
}

const VALID_TYPES = new Set([
  "mc",
  "tf",
  "short_answer",
  "fill_blank",
  "matching",
  "select_all",
  "free_response",
  "coding",
]);

const TYPE_ALIASES: Record<string, string> = {
  multiple_choice: "mc",
  choice: "mc",
  true_false: "tf",
  boolean: "tf",
  fill_in_blank: "fill_blank",
  blank: "fill_blank",
  essay: "free_response",
  programming: "coding",
  code: "coding",
};

const BLANK_MARKER = /_{2,}|…+|【\s*】|\(\s*\)|（\s*）/;

function stripCodeFences(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith("```")) {
    return trimmed;
  }
  const withoutOpen = trimmed.includes("\n") ? trimmed.split("\n").slice(1).join("\n") : trimmed.slice(3);
  return withoutOpen.endsWith("```") ? withoutOpen.slice(0, -3).trim() : withoutOpen.trim();
}

function parseLlmJson(text: string): unknown {
  const cleaned = stripCodeFences(text);
  try {
    return JSON.parse(cleaned);
  } catch {
    // fall through
  }

  const arrayStart = text.indexOf("[");
  const arrayEnd = text.lastIndexOf("]");
  if (arrayStart >= 0 && arrayEnd > arrayStart) {
    try {
      return JSON.parse(text.slice(arrayStart, arrayEnd + 1));
    } catch {
      // fall through
    }
  }

  const objectStart = text.indexOf("{");
  const objectEnd = text.lastIndexOf("}");
  if (objectStart >= 0 && objectEnd > objectStart) {
    try {
      return JSON.parse(text.slice(objectStart, objectEnd + 1));
    } catch {
      return null;
    }
  }

  return null;
}

function asQuestionArray(value: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(value)) {
    return value.filter((item): item is Record<string, unknown> => !!item && typeof item === "object");
  }
  if (value && typeof value === "object") {
    return [value as Record<string, unknown>];
  }
  return [];
}

function normalizeOptions(value: unknown): Record<string, string> | null {
  if (value == null) return null;
  if (Array.isArray(value)) {
    const map: Record<string, string> = {};
    value.forEach((item, index) => {
      const text = String(item ?? "").trim();
      if (!text) return;
      const label = String.fromCharCode(65 + index);
      map[label] = text;
    });
    return Object.keys(map).length ? map : null;
  }
  if (typeof value === "object") {
    const map: Record<string, string> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const text = String(item ?? "").trim();
      if (text) map[String(key).trim()] = text;
    }
    return Object.keys(map).length ? map : null;
  }
  return null;
}

function coerceType(raw: string): string {
  const cleaned = raw.trim().toLowerCase();
  if (VALID_TYPES.has(cleaned)) return cleaned;
  return TYPE_ALIASES[cleaned] ?? "mc";
}

function validateQuestion(question: Record<string, unknown>, index: number): string | null {
  const questionType = coerceType(String(question.question_type ?? ""));
  const prompt = String(question.question ?? "").trim();
  const correctAnswer = String(question.correct_answer ?? "").trim();
  const explanation = String(question.explanation ?? "").trim();
  const options = normalizeOptions(question.options);

  if (!prompt || prompt.length < 8) {
    return `第 ${index + 1} 题缺少有效题干（至少 8 个字符）。`;
  }
  if (!correctAnswer) return `第 ${index + 1} 题缺少 correct_answer。`;
  if (!explanation || explanation.length < 6) {
    return `第 ${index + 1} 题缺少有效解析（至少 6 个字符）。`;
  }

  if (questionType === "mc") {
    if (!options || Object.keys(options).length !== 4) {
      return `第 ${index + 1} 题（单选题）需要恰好 4 个选项 A–D。`;
    }
    const label = correctAnswer.toUpperCase();
    if (!["A", "B", "C", "D"].includes(label)) {
      return `第 ${index + 1} 题（单选题）的 correct_answer 必须是 A/B/C/D。`;
    }
  }

  if (questionType === "tf") {
    if (!["True", "False", "true", "false"].includes(correctAnswer)) {
      return `第 ${index + 1} 题（判断题）的 correct_answer 必须是 True 或 False。`;
    }
    if (options && Object.keys(options).length > 0) {
      return `第 ${index + 1} 题（判断题）不应包含 options。`;
    }
  }

  if (questionType === "fill_blank") {
    if (!BLANK_MARKER.test(prompt)) {
      return `第 ${index + 1} 题（填空题）题干需包含 _____ 空白占位符。`;
    }
    if (options && Object.keys(options).length > 0) {
      return `第 ${index + 1} 题（填空题）不应包含 options。`;
    }
  }

  if (questionType === "short_answer" || questionType === "free_response") {
    if (options && Object.keys(options).length > 0) {
      return `第 ${index + 1} 题（${questionType}）不应包含 options。`;
    }
  }

  if (questionType === "select_all") {
    if (!options || Object.keys(options).length < 4) {
      return `第 ${index + 1} 题（多选题）至少需要 4 个选项。`;
    }
    const labels = correctAnswer.split(/[,/;|]/).map((s) => s.trim()).filter(Boolean);
    if (labels.length < 2) {
      return `第 ${index + 1} 题（多选题）至少需要 2 个正确选项。`;
    }
  }

  if (questionType === "coding") {
    if (correctAnswer.length < 8) {
      return `第 ${index + 1} 题（编程题）需要提供参考代码。`;
    }
  }

  return null;
}

export function detectGeneratedQuizDraft(text: string): GeneratedQuizDetectionResult {
  const parsed = parseLlmJson(text);
  const questions = asQuestionArray(parsed);
  if (questions.length === 0) {
    return { draft: null, error: null };
  }

  for (const [index, question] of questions.entries()) {
    const error = validateQuestion(question, index);
    if (error) {
      return { draft: null, error };
    }
  }

  return {
    draft: {
      rawContent: text,
      questionCount: questions.length,
    },
    error: null,
  };
}
