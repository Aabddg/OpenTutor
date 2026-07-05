"use client";

import { useEffect, useRef, useState } from "react";
import DOMPurify from "dompurify";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { rehypeGithubAlerts } from "rehype-github-alerts";
import rehypeKatex from "rehype-katex";
import { buildMermaidFallbackText, stabilizeMermaidCode } from "@/lib/markdown/mermaid";
import { mermaidInitializeOptions, rehypeKatexOptions } from "@/lib/markdown/config";
import { prepareMarkdownForRender } from "@/lib/markdown/prepare";
import "katex/dist/katex.min.css";

type MermaidInstance = typeof import("mermaid")["default"];

let mermaidLoader: Promise<MermaidInstance> | null = null;

function getMermaid() {
  if (!mermaidLoader) {
    mermaidLoader = import("mermaid").then(({ default: mermaid }) => {
      mermaid.initialize(mermaidInitializeOptions);
      return mermaid;
    });
  }
  return mermaidLoader;
}

function createMermaidRenderId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `mermaid-${crypto.randomUUID()}`;
  }
  return `mermaid-${Math.random().toString(36).slice(2, 10)}`;
}

function MermaidBlock({ code }: { code: string }) {
  const renderIdRef = useRef<string | null>(null);
  const [svgMarkup, setSvgMarkup] = useState("");
  const [fallbackText, setFallbackText] = useState("");

  if (renderIdRef.current == null) {
    renderIdRef.current = createMermaidRenderId();
  }

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const mermaid = await getMermaid();
        const preparedCode = stabilizeMermaidCode(code);
        const renderId = renderIdRef.current ?? createMermaidRenderId();
        renderIdRef.current = renderId;
        const { svg } = await mermaid.render(renderId, preparedCode);
        if (!cancelled) {
          setSvgMarkup(
            DOMPurify.sanitize(svg, {
              USE_PROFILES: { svg: true, svgFilters: true },
            }),
          );
          setFallbackText("");
        }
      } catch {
        if (!cancelled) {
          setSvgMarkup("");
          setFallbackText(buildMermaidFallbackText(code));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [code]);

  if (svgMarkup) {
    return (
      <div
        className="my-4 flex justify-center [&_svg]:max-w-full [&_svg_text]:fill-foreground"
        dangerouslySetInnerHTML={{ __html: svgMarkup }}
      />
    );
  }

  if (fallbackText) {
    return (
      <div className="my-4">
        <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            Diagram preview unavailable. Showing a text outline instead.
          </p>
          <pre className="whitespace-pre-wrap text-sm text-foreground">{fallbackText}</pre>
        </div>
      </div>
    );
  }

  return (
    <div className="my-4">
      <div className="rounded-xl border border-border/40 bg-muted/10 px-3 py-2 text-xs text-muted-foreground">
        Rendering diagram...
      </div>
    </div>
  );
}

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

export function MarkdownRenderer({
  content,
  className,
}: MarkdownRendererProps) {
  const prepared = prepareMarkdownForRender(content);

  return (
    <div role="article" className={className}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
          [rehypeGithubAlerts, { supportLegacy: false }],
          [rehypeKatex, rehypeKatexOptions],
        ]}
        components={{
          code({ className: codeClassName, children, ...props }) {
            const match = /language-(\w+)/.exec(codeClassName || "");
            const language = match?.[1];

            if (language === "mermaid") {
              return <MermaidBlock code={String(children).trim()} />;
            }

            if (language) {
              return (
                <pre className="my-2 overflow-x-auto rounded-xl bg-muted/30 p-3.5 text-sm">
                  <code className={codeClassName} {...props}>
                    {children}
                  </code>
                </pre>
              );
            }

            return (
              <code className="rounded-md bg-muted/30 px-1 py-0.5 text-sm" {...props}>
                {children}
              </code>
            );
          },
          table({ children }) {
            return (
              <div className="my-4 overflow-x-auto rounded-xl border border-border/60">
                <table className="w-full min-w-[480px] border-collapse text-sm">
                  {children}
                </table>
              </div>
            );
          },
          thead({ children }) {
            return <thead className="bg-muted/40">{children}</thead>;
          },
          th({ children }) {
            return (
              <th className="border-b border-border/60 px-3 py-2.5 text-left font-semibold text-foreground whitespace-nowrap">
                {children}
              </th>
            );
          },
          td({ children }) {
            return (
              <td className="border-b border-border/40 px-3 py-2.5 align-top text-foreground/90">
                {children}
              </td>
            );
          },
          tr({ children }) {
            return <tr className="even:bg-muted/10">{children}</tr>;
          },
          p({ children }) {
            return <p className="leading-relaxed [&_.katex-display]:my-3">{children}</p>;
          },
          li({ children }) {
            return (
              <li className="leading-relaxed [&_.katex]:text-[1.05em] [&_.katex-display]:my-2 [&_.katex-display]:overflow-x-auto">
                {children}
              </li>
            );
          },
        }}
      >
        {prepared}
      </ReactMarkdown>
    </div>
  );
}
