import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QuizView } from "./quiz-view";
import { toast } from "sonner";

const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("@/store/course", () => ({
  useCourseStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({ contentTree: [] }),
}));

vi.mock("@/lib/api", async () => {
  const problems = [
    {
      id: "p1",
      question: "What color is the sky?",
      options: { a: "Red", b: "Blue", c: "Green" },
      difficulty_layer: 1,
      problem_metadata: { core_concept: "Atmosphere" },
    },
    {
      id: "p2",
      question: "2 + 2 = ?",
      options: { a: "3", b: "4", c: "5" },
      difficulty_layer: 1,
      problem_metadata: {},
    },
  ];
  return {
    listProblems: vi.fn().mockResolvedValue(problems),
    extractQuiz: vi.fn().mockResolvedValue({ problems_created: 5 }),
    submitAnswer: vi.fn().mockResolvedValue({
      is_correct: true,
      correct_answer: "b",
      explanation: "Blue is correct.",
      prerequisite_gaps: [],
    }),
  };
});

vi.mock("@/lib/i18n-context", () => ({
  useT: () => (key: string) => key,
  useTF: () => (key: string, vars?: Record<string, string | number>) =>
    key.replace("{n}", String(vars?.n ?? "")),
}));

vi.mock("sonner", () => ({
  toast: {
    warning: vi.fn(),
    success: vi.fn(),
  },
}));

vi.mock("@/store/workspace", () => ({
  useWorkspaceStore: Object.assign(
    (selector: (s: Record<string, unknown>) => unknown) =>
      selector({ sectionRefreshKey: { practice: 0 }, spaceLayout: { mode: "self_paced", blocks: [] } }),
    {
      getState: () => ({
        sectionRefreshKey: { practice: 0 },
        spaceLayout: { mode: "self_paced", blocks: [] },
        addBlock: vi.fn(),
        reorderBlocks: vi.fn(),
        setPracticeTab: vi.fn(),
      }),
    },
  ),
}));

vi.mock("@/lib/block-system/feature-unlock", () => ({
  updateUnlockContext: vi.fn(),
  getUnlockContext: () => ({ practiceAttempts: 0, hasWrongAnswer: false }),
}));

vi.mock("@/components/shared/ai-feature-blocked", () => ({
  AiFeatureBlocked: () => <div data-testid="ai-blocked" />,
}));

vi.mock("./practice-chapter-bar", () => ({
  PracticeChapterBar: () => null,
}));

vi.mock("./use-quiz-persistence", () => {
  const save = vi.fn();
  const load = vi.fn().mockReturnValue(null);
  const clear = vi.fn();
  return {
    useQuizPersistence: () => ({ save, load, clear }),
  };
});

async function selectAndSubmit(optionKey: string) {
  fireEvent.click(screen.getByTestId(`quiz-option-${optionKey}`));
  fireEvent.click(screen.getByTestId("quiz-submit-answer"));
}

describe("QuizView", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const api = await import("@/lib/api");
    vi.mocked(api.listProblems).mockResolvedValue([
      {
        id: "p1",
        question: "What color is the sky?",
        question_type: "mc",
        options: { a: "Red", b: "Blue", c: "Green" },
        order_index: 0,
        difficulty_layer: 1,
        problem_metadata: { core_concept: "Atmosphere", source_evidence: "Sky is blue due to Rayleigh scattering." },
      },
      {
        id: "p2",
        question: "2 + 2 = ?",
        question_type: "mc",
        options: { a: "3", b: "4", c: "5" },
        order_index: 1,
        difficulty_layer: 1,
        problem_metadata: {},
      },
    ]);
    vi.mocked(api.submitAnswer).mockResolvedValue({
      is_correct: true,
      correct_answer: "b",
      explanation: "Blue is correct.",
      prerequisite_gaps: [],
    });
  });

  it("shows loading state initially", async () => {
    render(<QuizView courseId="test" />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });
  });

  it("renders quiz question after loading", async () => {
    render(<QuizView courseId="test" />);
    await waitFor(() => {
      expect(screen.getByText("What color is the sky?")).toBeInTheDocument();
    });
  });

  it("has role=form with aria-label", async () => {
    render(<QuizView courseId="test" />);
    await waitFor(() => screen.getByText("What color is the sky?"));
    expect(screen.getByRole("form", { name: "quiz.ariaLabel" })).toBeInTheDocument();
  });

  it("does not submit immediately when option is clicked", async () => {
    const { submitAnswer } = await import("@/lib/api");
    render(<QuizView courseId="test" />);
    await waitFor(() => screen.getByText("What color is the sky?"));

    fireEvent.click(screen.getByTestId("quiz-option-b"));

    expect(submitAnswer).not.toHaveBeenCalled();
    expect(screen.getByTestId("quiz-submit-answer")).not.toBeDisabled();
  });

  it("submits answer when footer submit is clicked", async () => {
    const { submitAnswer } = await import("@/lib/api");
    render(<QuizView courseId="test" />);
    await waitFor(() => screen.getByText("What color is the sky?"));

    await selectAndSubmit("b");

    await waitFor(() => {
      expect(submitAnswer).toHaveBeenCalledWith("p1", "b", expect.any(Number));
    });
  });

  it("allows changing selection before submit", async () => {
    const { submitAnswer } = await import("@/lib/api");
    render(<QuizView courseId="test" />);
    await waitFor(() => screen.getByText("What color is the sky?"));

    fireEvent.click(screen.getByTestId("quiz-option-a"));
    fireEvent.click(screen.getByTestId("quiz-option-b"));
    fireEvent.click(screen.getByTestId("quiz-submit-answer"));

    await waitFor(() => {
      expect(submitAnswer).toHaveBeenCalledWith("p1", "b", expect.any(Number));
    });
  });

  it("shows explanation after submitting", async () => {
    render(<QuizView courseId="test" />);
    await waitFor(() => screen.getByText("What color is the sky?"));

    await selectAndSubmit("b");

    await waitFor(() => {
      expect(screen.getByText(/Blue is correct/)).toBeInTheDocument();
    });
  });

  it("hides source evidence until expanded", async () => {
    render(<QuizView courseId="test" />);
    await waitFor(() => screen.getByText("What color is the sky?"));

    expect(screen.queryByTestId("quiz-source-evidence")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("quiz.showSourceEvidence"));

    expect(screen.getByTestId("quiz-source-evidence")).toBeInTheDocument();
  });

  it("shows session summary after last question is submitted", async () => {
    const { submitAnswer } = await import("@/lib/api");
    vi.mocked(submitAnswer)
      .mockResolvedValueOnce({
        is_correct: true,
        correct_answer: "b",
        explanation: "Blue is correct.",
        prerequisite_gaps: [],
      })
      .mockResolvedValueOnce({
        is_correct: false,
        correct_answer: "b",
        explanation: "Four.",
        prerequisite_gaps: [],
      });

    render(<QuizView courseId="test" />);
    await waitFor(() => screen.getByText("What color is the sky?"));

    await selectAndSubmit("b");

    fireEvent.click(screen.getByText("quiz.next"));
    await waitFor(() => screen.getByText("2 + 2 = ?"));

    await selectAndSubmit("a");

    await waitFor(() => {
      expect(screen.getByTestId("quiz-session-summary")).toBeInTheDocument();
      expect(screen.getByText("quiz.sessionComplete.title")).toBeInTheDocument();
    });
    expect(toast.success).toHaveBeenCalledWith("quiz.sessionComplete.title");
  });

  it("shows fallback feedback when explanation details are missing", async () => {
    const { submitAnswer } = await import("@/lib/api");
    vi.mocked(submitAnswer).mockResolvedValueOnce({
      is_correct: false,
      correct_answer: null,
      explanation: null,
      prerequisite_gaps: [],
    });

    render(<QuizView courseId="test" />);
    await waitFor(() => screen.getByText("What color is the sky?"));

    await selectAndSubmit("b");

    await waitFor(() => {
      expect(screen.getByText("quiz.answerRecorded")).toBeInTheDocument();
      expect(screen.getByText("quiz.feedbackUnavailable")).toBeInTheDocument();
    });
    expect(toast.warning).toHaveBeenCalledWith("quiz.feedbackWarning");
  });

  it("navigates to next question", async () => {
    render(<QuizView courseId="test" />);
    await waitFor(() => screen.getByText("What color is the sky?"));

    fireEvent.click(screen.getByText("quiz.next"));

    await waitFor(() => {
      expect(screen.getByText("2 + 2 = ?")).toBeInTheDocument();
    });
  });

  it("disables previous button on first question", async () => {
    render(<QuizView courseId="test" />);
    await waitFor(() => screen.getByText("What color is the sky?"));
    expect(screen.getByText("quiz.prev")).toBeDisabled();
  });

  it("submits fill_blank answer via footer submit", async () => {
    const { listProblems, submitAnswer } = await import("@/lib/api");
    vi.mocked(listProblems).mockResolvedValue([
      {
        id: "fb1",
        question_type: "fill_blank",
        question: "UI UX Pro Max 提供了 _____ 种不同的风格。",
        options: null,
        order_index: 0,
        difficulty_layer: 1,
        problem_metadata: {},
      },
    ]);

    render(<QuizView courseId="fill-blank-submit-test" />);
    await waitFor(() => {
      expect(screen.getByLabelText("quiz.text.ariaLabel")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText("quiz.text.ariaLabel"), { target: { value: "57" } });
    fireEvent.click(screen.getByTestId("quiz-submit-answer"));

    await waitFor(() => {
      expect(submitAnswer).toHaveBeenCalledWith("fb1", "57", expect.any(Number));
    });
  });
});
