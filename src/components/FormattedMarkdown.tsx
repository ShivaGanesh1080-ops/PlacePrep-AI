"use client";

import React from "react";
import katex from "katex";

interface FormattedMarkdownProps {
  content: string;
}

function renderKatexHtml(expr: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return null;
  }
}

/**
 * Renders inline text:
 * - Inline LaTeX: \( ... \) and $ ... $
 * - **bold** and __bold__
 * - `inline code`
 * - *italic* and [link](https://...)
 */
function parseInlineMarkdown(text: string): React.ReactNode[] {
  if (!text) return [];

  const normalized = text.replace(/__([^_]+)__/g, "**$1**");
  const tokens: React.ReactNode[] = [];

  // Match: \(math\), $math$ (non-currency: doesn't start with digit+space or stand alone), **bold**, `code`, [text](url), *italic*
  const regex =
    /(\\\((?:\\.|[^\\])+?\\\)|\$(?!\d[\d,.\s]*(?:k|m|b|lpa|\s|$))[^$\n]+?\$|\*\*[^*]+?\*\*|`[^`]+?`|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*[^*]+?\*)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(normalized)) !== null) {
    const textBefore = normalized.substring(lastIndex, match.index);
    if (textBefore) {
      tokens.push(textBefore.replace(/\*\*/g, ""));
    }

    const token = match[0];
    const key = `inline-${match.index}`;

    if (
      (token.startsWith("\\(") && token.endsWith("\\)")) ||
      (token.startsWith("$") && token.endsWith("$") && token.length >= 3)
    ) {
      const expr = token.startsWith("\\(") ? token.slice(2, -2) : token.slice(1, -1);
      const html = renderKatexHtml(expr, false);
      if (html) {
        tokens.push(
          <span
            key={key}
            className="inline-block max-w-full overflow-x-auto align-middle px-0.5"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      } else {
        tokens.push(<code key={key}>{expr}</code>);
      }
    } else if (token.startsWith("**") && token.endsWith("**") && token.length >= 4) {
      const inner = token.slice(2, -2);
      tokens.push(
        <strong key={key} className="font-semibold text-slate-900">
          {parseInlineMarkdown(inner)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`") && token.length >= 2) {
      const inner = token.slice(1, -1);
      tokens.push(
        <code
          key={key}
          className="px-1.5 py-0.5 mx-0.5 rounded-md bg-slate-100 text-indigo-700 font-mono text-[11px] font-medium border border-slate-200 break-words inline-block max-w-full align-middle"
        >
          {inner}
        </code>
      );
    } else if (token.startsWith("[") && token.includes("](") && token.endsWith(")")) {
      const splitIdx = token.indexOf("](");
      const label = token.slice(1, splitIdx);
      const href = token.slice(splitIdx + 2, -1);
      tokens.push(
        <a
          key={key}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-indigo-600 hover:text-indigo-800 underline underline-offset-2 font-medium break-all"
        >
          {label}
        </a>
      );
    } else if (token.startsWith("*") && token.endsWith("*") && token.length >= 2) {
      const inner = token.slice(1, -1);
      tokens.push(
        <em key={key} className="italic text-slate-700">
          {inner}
        </em>
      );
    } else {
      tokens.push(token);
    }

    lastIndex = regex.lastIndex;
  }

  const remaining = normalized.substring(lastIndex);
  if (remaining) {
    tokens.push(remaining.replace(/\*\*/g, ""));
  }

  return tokens.length > 0 ? tokens : [normalized.replace(/\*\*/g, "")];
}

function isTableSeparatorRow(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|") || !trimmed.includes("-")) return false;
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(trimmed);
}

function splitTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((c) => c.trim());
}

export default function FormattedMarkdown({ content }: FormattedMarkdownProps) {
  if (!content) return null;

  // Split out display math blocks (\[ ... \] and $$ ... $$) before line parsing
  const blockSegments = content.split(/(\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$)/g);
  const elements: React.ReactNode[] = [];
  let keySeq = 0;

  for (const seg of blockSegments) {
    if (!seg) continue;

    if (
      (seg.startsWith("\\[") && seg.endsWith("\\]")) ||
      (seg.startsWith("$$") && seg.endsWith("$$"))
    ) {
      const expr = seg.slice(2, -2);
      const html = renderKatexHtml(expr, true);
      elements.push(
        <div
          key={`math-block-${keySeq++}`}
          className="my-2.5 px-3 py-2.5 rounded-xl bg-white border border-slate-200/80 shadow-2xs w-full max-w-full overflow-x-auto text-center"
        >
          {html ? (
            <div dangerouslySetInnerHTML={{ __html: html }} />
          ) : (
            <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap">{expr}</pre>
          )}
        </div>
      );
      continue;
    }

    const lines = seg.split("\n");
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        elements.push(<div key={`empty-${keySeq++}`} className="h-1.5" />);
        i++;
        continue;
      }

      // Markdown Table detection: header row + separator row
      if (
        trimmed.includes("|") &&
        i + 1 < lines.length &&
        isTableSeparatorRow(lines[i + 1])
      ) {
        const headers = splitTableCells(trimmed);
        i += 2; // skip header + separator
        const rows: string[][] = [];
        while (i < lines.length && lines[i].trim().includes("|") && !lines[i].trim().startsWith(">")) {
          rows.push(splitTableCells(lines[i]));
          i++;
        }

        elements.push(
          <div
            key={`table-${keySeq++}`}
            className="my-2.5 w-full max-w-full overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs"
          >
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-100/80 border-b border-slate-200">
                <tr>
                  {headers.map((h, hIdx) => (
                    <th
                      key={hIdx}
                      className="px-3 py-2 font-semibold text-slate-900 whitespace-nowrap"
                    >
                      {parseInlineMarkdown(h)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50/70">
                    {headers.map((_, cIdx) => (
                      <td key={cIdx} className="px-3 py-2 text-slate-700 align-top">
                        {parseInlineMarkdown(row[cIdx] ?? "")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }

      // Headings ####, ###, ##, #
      if (trimmed.startsWith("#### ")) {
        elements.push(
          <h4 key={`h4-${keySeq++}`} className="text-[13px] font-bold text-slate-900 mt-2.5 mb-1">
            {parseInlineMarkdown(trimmed.substring(5))}
          </h4>
        );
        i++;
        continue;
      }
      if (trimmed.startsWith("### ")) {
        elements.push(
          <h3 key={`h3-${keySeq++}`} className="text-sm font-bold text-slate-900 mt-3 mb-1">
            {parseInlineMarkdown(trimmed.substring(4))}
          </h3>
        );
        i++;
        continue;
      }
      if (trimmed.startsWith("## ")) {
        elements.push(
          <h2 key={`h2-${keySeq++}`} className="text-base font-bold text-slate-900 mt-3.5 mb-1.5">
            {parseInlineMarkdown(trimmed.substring(3))}
          </h2>
        );
        i++;
        continue;
      }
      if (trimmed.startsWith("# ")) {
        elements.push(
          <h1 key={`h1-${keySeq++}`} className="text-lg font-extrabold text-slate-900 mt-3.5 mb-2">
            {parseInlineMarkdown(trimmed.substring(2))}
          </h1>
        );
        i++;
        continue;
      }

      // Horizontal Rule
      if (trimmed === "---" || trimmed === "***") {
        elements.push(<hr key={`hr-${keySeq++}`} className="my-2.5 border-slate-200" />);
        i++;
        continue;
      }

      // Blockquote
      if (trimmed.startsWith("> ")) {
        elements.push(
          <blockquote
            key={`bq-${keySeq++}`}
            className="my-1.5 pl-3 pr-2 py-1.5 border-l-3 border-indigo-400 bg-indigo-50/40 rounded-r-lg text-slate-700 break-words"
          >
            {parseInlineMarkdown(trimmed.substring(2))}
          </blockquote>
        );
        i++;
        continue;
      }

      // Bullet points
      if (trimmed.startsWith("* ") || trimmed.startsWith("- ") || trimmed.startsWith("• ")) {
        elements.push(
          <div key={`bullet-${keySeq++}`} className="flex items-start gap-2 pl-1.5 sm:pl-2 my-1 text-slate-700 min-w-0">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0 mt-1.5" />
            <div className="flex-1 min-w-0 leading-relaxed break-words">
              {parseInlineMarkdown(trimmed.substring(2))}
            </div>
          </div>
        );
        i++;
        continue;
      }

      // Numbered lists
      const numMatch = trimmed.match(/^(\d+)\.\s+(.*)/);
      if (numMatch) {
        elements.push(
          <div key={`num-${keySeq++}`} className="flex items-start gap-2 pl-1.5 sm:pl-2 my-1 text-slate-700 min-w-0">
            <span className="font-bold text-indigo-600 text-xs shrink-0 min-w-4">
              {numMatch[1]}.
            </span>
            <div className="flex-1 min-w-0 leading-relaxed break-words">
              {parseInlineMarkdown(numMatch[2])}
            </div>
          </div>
        );
        i++;
        continue;
      }

      // Standard paragraph line
      elements.push(
        <p key={`p-${keySeq++}`} className="leading-relaxed text-slate-700 my-0.5 break-words">
          {parseInlineMarkdown(line)}
        </p>
      );
      i++;
    }
  }

  return <div className="space-y-0.5 text-[13px] sm:text-xs text-slate-800 min-w-0 break-words">{elements}</div>;
}
