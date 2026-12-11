const GUI_OR_PLOT_MARKERS = [
  "turtle",
  "tkinter",
  "pygame",
  "plt.show",
  "matplotlib",
  "seaborn",
  "cv2.imshow",
];

/**
 * Builds a minimal sanitized environment for sandboxed child processes so
 * server secrets (API keys, DB URLs, NextAuth secrets) are never exposed
 * via process.env or os.environ.
 */
export function buildSandboxEnv(runDir: string): NodeJS.ProcessEnv {
  const safePath =
    process.platform === "win32"
      ? process.env.PATH || "C:\\Windows\\System32;C:\\Windows"
      : "/usr/local/bin:/usr/bin:/bin:/usr/lib/jvm/default-jvm/bin:/usr/lib/jvm/java-17-openjdk/bin";

  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "production",
    PATH: safePath,
    HOME: runDir,
    TMPDIR: runDir,
    TMP: runDir,
    TEMP: runDir,
    LANG: "C.UTF-8",
    PYTHONNOUSERSITE: "1",
    PYTHONDONTWRITEBYTECODE: "1",
  };

  if (process.platform === "win32" && process.env.SystemRoot) {
    env.SystemRoot = process.env.SystemRoot;
  }

  return env;
}

export function isDesktopGuiOrPlotCode(lang: string, code: string): boolean {
  const lowerLang = lang.toLowerCase();
  if (!lowerLang.includes("python") && !lowerLang.includes("py")) {
    return false;
  }
  return GUI_OR_PLOT_MARKERS.some((marker) => code.includes(marker));
}

/**
 * Resolves the source filename class (required by javac for `public class`)
 * and entry class containing `main(...)` for sandboxed single-file Java execution.
 */
export function detectJavaClassNames(code: string): {
  fileClass: string;
  mainClass: string;
} {
  const publicClassMatch = code.match(
    /\bpublic\s+(?:final\s+)?class\s+([A-Za-z_][A-Za-z0-9_]*)\b/
  );

  // Track top-level class scopes cleanly so helper classes above Main don't capture Main's entrypoint
  const classRegex = /\b(?:public\s+|final\s+|abstract\s+)*class\s+([A-Za-z_][A-Za-z0-9_]*)\b/g;
  let firstClass: string | null = null;
  let mainClass: string | null = null;
  let match: RegExpExecArray | null;

  while ((match = classRegex.exec(code)) !== null) {
    const className = match[1];
    if (!firstClass) firstClass = className;

    const openBraceIdx = code.indexOf("{", match.index);
    if (openBraceIdx === -1) continue;

    let depth = 0;
    let closeBraceIdx = -1;
    for (let i = openBraceIdx; i < code.length; i++) {
      if (code[i] === "{") depth++;
      else if (code[i] === "}") {
        depth--;
        if (depth === 0) {
          closeBraceIdx = i;
          break;
        }
      }
    }

    const body =
      closeBraceIdx !== -1 ? code.slice(openBraceIdx, closeBraceIdx + 1) : code.slice(openBraceIdx);
    if (/\bpublic\s+static\s+void\s+main\s*\(/.test(body)) {
      mainClass = className;
      break;
    }
  }

  const fileClass = publicClassMatch?.[1] || mainClass || firstClass || "Main";
  return {
    fileClass,
    mainClass: mainClass || fileClass,
  };
}
