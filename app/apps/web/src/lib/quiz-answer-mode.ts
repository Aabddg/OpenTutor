export type QuizAnswerMode = "mc" | "tf" | "text" | "textarea" | "coding";

/** Map backend question_type + options to the UI control we should render. */
export function resolveQuizAnswerMode(
  questionType: string,
  optionCount: number,
): QuizAnswerMode {
  const type = (questionType || "mc").toLowerCase();

  if (type === "coding") return "coding";
  if (type === "tf") return "tf";
  if (type === "fill_blank") return "text";
  if (type === "short_answer" || type === "free_response") return "textarea";
  if (type === "mc" || type === "select_all" || type === "matching") {
    return optionCount > 0 ? "mc" : "text";
  }
  return optionCount > 0 ? "mc" : "text";
}
