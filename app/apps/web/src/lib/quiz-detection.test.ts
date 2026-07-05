import { describe, it, expect } from "vitest";
import { detectGeneratedQuizDraft } from "./quiz-detection";

describe("detectGeneratedQuizDraft", () => {
  it("accepts valid fill_blank question", () => {
    const raw = JSON.stringify([
      {
        question_type: "fill_blank",
        question: "UI UX Pro Max 提供了 _____ 种风格。",
        options: null,
        correct_answer: "57",
        explanation: "文档中明确列出了 57 种落地页风格。",
      },
    ]);
    const result = detectGeneratedQuizDraft(raw);
    expect(result.error).toBeNull();
    expect(result.draft?.questionCount).toBe(1);
  });

  it("rejects mc without four options", () => {
    const raw = JSON.stringify([
      {
        question_type: "mc",
        question: "以下哪一项描述是正确的？",
        options: { A: "一", B: "二" },
        correct_answer: "A",
        explanation: "选项 A 是正确的。",
      },
    ]);
    const result = detectGeneratedQuizDraft(raw);
    expect(result.draft).toBeNull();
    expect(result.error).toMatch(/4 个选项/);
  });

  it("coerces type aliases", () => {
    const raw = JSON.stringify([
      {
        question_type: "multiple_choice",
        question: "以下哪项是正确的描述？",
        options: { A: "一", B: "二", C: "三", D: "四" },
        correct_answer: "B",
        explanation: "根据材料，选项 B 最符合题意。",
      },
    ]);
    const result = detectGeneratedQuizDraft(raw);
    expect(result.error).toBeNull();
  });
});
