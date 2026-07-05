"use client";

import { useT } from "@/lib/i18n-context";
import type { QuizAnswerMode } from "@/lib/quiz-answer-mode";
import { Input } from "@/components/ui/input";
import { QuizOptions } from "./quiz-options";

interface QuizAnswerPanelProps {
  mode: QuizAnswerMode;
  optionKeys: string[];
  options: Record<string, string>;
  textInput: string;
  onTextInputChange: (value: string) => void;
  selectedOption: string | null;
  result: { correct_answer?: string | null; is_correct: boolean } | null;
  submitting: boolean;
  answered: boolean;
  onSelect: (key: string) => void;
}

export function QuizAnswerPanel({
  mode,
  optionKeys,
  options,
  textInput,
  onTextInputChange,
  selectedOption,
  result,
  submitting,
  answered,
  onSelect,
}: QuizAnswerPanelProps) {
  const t = useT();
  const locked = !!result || submitting || answered;

  if (mode === "mc") {
    return (
      <QuizOptions
        optionKeys={optionKeys}
        options={options}
        selectedOption={selectedOption}
        result={result}
        submitting={submitting}
        locked={answered}
        onSelect={onSelect}
      />
    );
  }

  if (mode === "tf") {
    const tfOptions = { True: t("quiz.tf.true"), False: t("quiz.tf.false") };
    return (
      <QuizOptions
        optionKeys={["True", "False"]}
        options={tfOptions}
        selectedOption={selectedOption}
        result={result}
        submitting={submitting}
        locked={answered}
        onSelect={onSelect}
      />
    );
  }

  if (mode === "text") {
    return (
      <Input
        type="text"
        className="text-sm"
        placeholder={t("quiz.text.placeholder")}
        value={textInput}
        onChange={(e) => onTextInputChange(e.target.value)}
        disabled={locked}
        aria-label={t("quiz.text.ariaLabel")}
      />
    );
  }

  if (mode === "textarea") {
    return (
      <textarea
        className="w-full rounded-lg border border-border bg-muted/30 text-sm p-3 min-h-[100px] resize-y focus:outline-none focus:ring-2 focus:ring-ring disabled:opacity-50"
        placeholder={t("quiz.textarea.placeholder")}
        value={textInput}
        onChange={(e) => onTextInputChange(e.target.value)}
        disabled={locked}
        aria-label={t("quiz.textarea.ariaLabel")}
      />
    );
  }

  return null;
}
