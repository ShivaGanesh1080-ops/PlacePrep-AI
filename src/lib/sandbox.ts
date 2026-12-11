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
      : "/usr/local/bin:/usr/bin:/bin";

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
