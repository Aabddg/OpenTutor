/**
 * Normalize markdown for rendering — driven by config/markdown/format.json.
 */

import { isDisplayMath, latexCommandRe, normalizationConfig } from "./config";
import { stabilizeMarkdownMermaidBlocks } from "./mermaid";

const LIST_LINE_RE = /^\s*(?:[-*+]|\d+\.)\s+/;

function isListLine(line: string): boolean {
  return LIST_LINE_RE.test(line);
}

function isTableLine(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith("|") && trimmed.includes("|", 1);
}

function containsLatexCommands(text: string): boolean {
  return latexCommandRe.test(text);
}

function escapePercentInMath(latex: string): string {
  if (!normalizationConfig.escapePercentInMath) {
    return latex;
  }
  return latex.replace(/(?<!\\)%/g, "\\%");
}

/** Double `\` before LaTeX commands so list-item markdown escapes do not break math. */
function escapeBackslashesInMathBody(body: string): string {
  return body.replace(/\\(?=[a-zA-Z%{}|[\]])/g, "\\\\");
}

/** Fix $...$ / $$...$$ bodies for CommonMark list escaping (micromark + remark-math). */
export function escapeBackslashesInMathDelimiters(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => {
      if (!isListLine(line)) {
        return line;
      }

      let text = line;
      text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_match, body: string) => {
        return `$$${escapeBackslashesInMathBody(body.trim())}$$`;
      });
      text = text.replace(/\$([^\$\n]+?)\$/g, (_match, body: string) => {
        return `$${escapeBackslashesInMathBody(body.trim())}$`;
      });
      return text;
    })
    .join("\n");
}

export function normalizeMarkdownMath(markdown: string): string {
  const prefixes = normalizationConfig.parenLatexOpenPrefixes;

  return markdown
    .split("\n")
    .map((line) => {
      if (!containsLatexCommands(line)) {
        return line;
      }
      if (/^\s*\${1,2}[\s\S]+\${1,2}\s*$/.test(line)) {
        return line;
      }

      const inlineOnly = isListLine(line);
      let result = "";
      let cursor = 0;

      while (cursor < line.length) {
        const candidates = prefixes
          .map((prefix) => line.indexOf(prefix, cursor))
          .filter((idx) => idx !== -1);
        if (candidates.length === 0) {
          result += line.slice(cursor);
          break;
        }

        const nextOpen = Math.min(...candidates);
        result += line.slice(cursor, nextOpen);

        let depth = 0;
        let closeIdx = -1;
        for (let i = nextOpen; i < line.length; i++) {
          if (line[i] === "(") depth++;
          else if (line[i] === ")") {
            depth--;
            if (depth === 0) {
              closeIdx = i;
              break;
            }
          }
        }

        if (closeIdx === -1) {
          result += line.slice(nextOpen);
          break;
        }

        const inner = escapePercentInMath(line.slice(nextOpen + 1, closeIdx).trim());
        if (containsLatexCommands(inner)) {
          const display = !inlineOnly && isDisplayMath(inner);
          result += display ? `\n\n$$${inner}$$\n\n` : `$${inner}$`;
        } else {
          result += line.slice(nextOpen, closeIdx + 1);
        }

        cursor = closeIdx + 1;
      }

      return result;
    })
    .join("\n");
}

export function normalizeMarkdownTables(markdown: string): string {
  if (!normalizationConfig.splitJammedTableRows) {
    return markdown;
  }

  const jamRe = new RegExp(normalizationConfig.tableRowJamPattern, "g");
  const output: string[] = [];

  for (const line of markdown.split("\n")) {
    if (isTableLine(line) && jamRe.test(line)) {
      output.push(...line.replace(jamRe, "|\n|").split("\n"));
    } else {
      output.push(line);
    }
  }

  return output.join("\n");
}

function spreadInlineFormulas(markdown: string): string {
  if (!normalizationConfig.spreadInlineFormulas) {
    return markdown;
  }

  let text = markdown;
  let prev = "";
  while (text !== prev) {
    prev = text;
    text = text.replace(/(\$\$[^$]+\$\$)\s+(\$\$[^$]+\$\$)/g, "$1\n\n$2");
    text = text.replace(/(\$[^$\n]+\$)\s+(\$[^$\n]+\$)/g, "$1\n\n$2");
  }
  return text;
}

/** Pull display math out of list items so $$ does not break list parsing. */
function splitDisplayMathOutOfListItems(markdown: string): string {
  const lines = markdown.split("\n");
  const output: string[] = [];

  for (const line of lines) {
    if (!isListLine(line) || !line.includes("$$")) {
      output.push(line);
      continue;
    }

    const marker = line.match(LIST_LINE_RE)?.[0] ?? "- ";
    const body = line.slice(marker.length);
    const parts = body.split(/\n?\s*\$\$([\s\S]+?)\$\$\s*/);

    if (parts.length === 1) {
      output.push(line);
      continue;
    }

    output.push(`${marker}${parts[0].trimEnd()}`);
    for (let i = 1; i < parts.length; i += 2) {
      const math = parts[i]?.trim();
      const tail = parts[i + 1]?.trim() ?? "";
      if (math) {
        output.push("");
        output.push(`$$${math}$$`);
        output.push("");
      }
      if (tail) {
        output.push(`${marker}${tail}`);
      }
    }
  }

  return output.join("\n");
}

export function prepareMarkdownForRender(markdown: string): string {
  let text = markdown;

  for (const step of normalizationConfig.order) {
    switch (step) {
      case "math":
        text = normalizeMarkdownMath(text);
        break;
      case "tables":
        text = normalizeMarkdownTables(text);
        break;
      case "spreadFormulas":
        text = spreadInlineFormulas(text);
        break;
      case "escapeMathBackslashes":
        text = escapeBackslashesInMathDelimiters(text);
        break;
      case "splitListDisplayMath":
        text = splitDisplayMathOutOfListItems(text);
        break;
      case "mermaid":
        if (normalizationConfig.stabilizeMermaidBlocks) {
          text = stabilizeMarkdownMermaidBlocks(text);
        }
        break;
      default:
        break;
    }
  }

  return text;
}
