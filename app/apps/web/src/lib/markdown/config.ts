/**
 * Shared markdown format config — mirrors config/markdown/format.json.
 * Render stack aligned with Docusaurus v3: remark-gfm + remark-math + rehype-katex.
 */
import formatJson from "../../../../../config/markdown/format.json";

export type MarkdownFormatConfig = typeof formatJson;

export const markdownFormatConfig: MarkdownFormatConfig = formatJson;

export const normalizationConfig = markdownFormatConfig.normalization;
export const katexConfig = markdownFormatConfig.katex;
export const mermaidConfig = markdownFormatConfig.mermaid;
export const renderStackConfig = markdownFormatConfig.renderStack;

/** Compiled once — same pattern as backend markdown_config.latex_command_pattern(). */
export const latexCommandRe = new RegExp(
  "\\\\(?:" + normalizationConfig.latexCommands.join("|") + ")\\b",
);

export function isDisplayMath(inner: string): boolean {
  const { displayMathTriggers } = normalizationConfig;
  return (
    displayMathTriggers.commands.some((cmd) => inner.includes(`\\${cmd}`)) ||
    inner.length >= displayMathTriggers.minInnerLength
  );
}

export function buildAiOutputRulesSnippet(): string {
  const { aiOutputRules } = markdownFormatConfig;
  const lines = ["Follow these markdown output rules:"];
  for (const group of ["math", "tables", "mermaid", "alerts", "guided", "general"] as const) {
    for (const item of aiOutputRules[group]) {
      lines.push(`- ${item}`);
    }
  }
  return lines.join("\n");
}

/** rehype-katex options — see https://github.com/remarkjs/rehype-katex */
export const rehypeKatexOptions = {
  strict: katexConfig.strict as boolean | "warn" | "error" | ((errorCode: string) => boolean | "warn" | "error"),
  trust: katexConfig.trust,
  errorColor: katexConfig.errorColor,
};

/** Mermaid.initialize() options — see Docusaurus theme-mermaid */
export const mermaidInitializeOptions = {
  ...mermaidConfig.initialize,
  theme: mermaidConfig.initialize.theme as "default" | "dark" | "forest" | "neutral" | "base" | "null",
};
