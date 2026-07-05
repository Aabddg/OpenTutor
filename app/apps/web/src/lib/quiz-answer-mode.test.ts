import { describe, it, expect } from "vitest";
import { resolveQuizAnswerMode } from "./quiz-answer-mode";

describe("resolveQuizAnswerMode", () => {
  it("uses text input for fill_blank", () => {
    expect(resolveQuizAnswerMode("fill_blank", 0)).toBe("text");
  });

  it("uses textarea for short_answer", () => {
    expect(resolveQuizAnswerMode("short_answer", 0)).toBe("textarea");
  });

  it("uses tf buttons for true/false", () => {
    expect(resolveQuizAnswerMode("tf", 0)).toBe("tf");
  });

  it("uses mc when options exist", () => {
    expect(resolveQuizAnswerMode("mc", 4)).toBe("mc");
  });

  it("falls back to text when mc has no options", () => {
    expect(resolveQuizAnswerMode("mc", 0)).toBe("text");
  });

  it("uses coding mode for coding questions", () => {
    expect(resolveQuizAnswerMode("coding", 0)).toBe("coding");
  });
});
