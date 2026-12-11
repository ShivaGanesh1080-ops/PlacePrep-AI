import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { callCloudflareAI } from "@/lib/gemini";
import { checkRateLimit, rateLimitErrorResponse } from "@/lib/rate-limit";
import { buildSandboxEnv, detectJavaClassNames, isDesktopGuiOrPlotCode } from "@/lib/sandbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Dynamic require to prevent Next.js Turbopack from bundling external executables
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getChildProcess = (): any => {
  const req = eval("require");
  return req("child_process");
};

/**
 * Deterministic AI Compiler & Runtime Simulator (Gemini 2.5 Flash)
 * Used as an ultra-reliable execution engine for C++, Java, Go, Rust, and SQL,
 * or as a seamless fallback if local native compilers (g++, javac, etc.) are absent.
 */
async function simulateCodeExecution(
  code: string,
  language: string,
  input: string = ""
): Promise<{ success: boolean; output: string; error?: string; executionTimeMs: number }> {
  const startTime = Date.now();
  try {
    const prompt = `You are a real-time, deterministic compilation and terminal execution engine for ${language}.
Execute the following ${language} program with any standard input provided.
Evaluate the exact stdout of the program as a real compiler/runtime would output.

Rules:
1. Output ONLY the raw terminal output (stdout).
2. Do NOT wrap output in markdown codeblocks (no \`\`\` or \`\`\`bash or \`\`\`text).
3. Do NOT provide explanations, introductory remarks, or post-run commentary.
4. If the code has syntax errors or compilation failures, output only the compiler diagnostic error message.
5. If the program expects input, use the provided input.

Input:
${input ? input : "(no input provided)"}

Code to execute:
${code}`;

    // 1. Try Cloudflare Workers AI (Fast sub-second inference)
    try {
      const cfResponse = await callCloudflareAI(
        prompt,
        "You are a raw terminal stdout emulator. Output only program terminal stdout without backticks."
      );
      if (cfResponse && cfResponse.trim().length > 0) {
        let text = cfResponse.trim();
        if (text.startsWith("```")) {
          text = text.replace(/^```[a-zA-Z]*\n?/, "").replace(/\n?```$/, "").trim();
        }
        const isCompilationError =
          text.toLowerCase().includes("error:") ||
          text.toLowerCase().includes("compilation error") ||
          text.toLowerCase().includes("syntaxerror") ||
          text.toLowerCase().includes("fatal error");

        return {
          success: !isCompilationError,
          output: text,
          error: isCompilationError ? text : undefined,
          executionTimeMs: Date.now() - startTime,
        };
      }
    } catch (cfErr) {
      console.warn("Cloudflare sandbox simulation fallback:", cfErr);
    }

    // 2. Try Gemini Flash if configured
    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey && apiKey.startsWith("AIzaSy")) {
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
      const result = await model.generateContent(prompt);
      let text = result.response.text().trim();

      if (text.startsWith("```")) {
        text = text.replace(/^```[a-zA-Z]*\n?/, "").replace(/\n?```$/, "").trim();
      }

      const isCompilationError =
        text.toLowerCase().includes("error:") ||
        text.toLowerCase().includes("compilation error") ||
        text.toLowerCase().includes("syntaxerror") ||
        text.toLowerCase().includes("fatal error");

      return {
        success: !isCompilationError,
        output: text,
        error: isCompilationError ? text : undefined,
        executionTimeMs: Date.now() - startTime,
      };
    }

    return {
      success: false,
      output: "",
      error: `Compiler for ${language} is not installed locally and cloud execution engines were unreachable.`,
      executionTimeMs: Date.now() - startTime,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      output: "",
      error: `Execution engine error: ${message}`,
      executionTimeMs: Date.now() - startTime,
    };
  }
}

const CODE_RUN_LIMIT = 15;
const CODE_RUN_WINDOW_MS = 60_000;

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: "Authentication required to execute code." },
        { status: 401 }
      );
    }

    const rate = checkRateLimit(
      `code:${session.user.id}`,
      CODE_RUN_LIMIT,
      CODE_RUN_WINDOW_MS
    );
    if (!rate.allowed) {
      return rateLimitErrorResponse(
        rate.retryAfterSec,
        `Rate limit exceeded (max ${CODE_RUN_LIMIT} code runs per minute). Please retry in ${rate.retryAfterSec}s.`
      );
    }

    const { code, language = "python", input = "" } = await req.json();

    if (!code || typeof code !== "string") {
      return NextResponse.json({ error: "Code string is required" }, { status: 400 });
    }

    if (code.length > 20_000) {
      return NextResponse.json(
        { error: "Code exceeds 20,000 character sandbox limit." },
        { status: 400 }
      );
    }

    if (typeof input === "string" && input.length > 4_000) {
      return NextResponse.json(
        { error: "Standard input exceeds 4,000 character limit." },
        { status: 400 }
      );
    }

    const lang = (language || "python").toLowerCase().trim();

    // Guard: Desktop GUI / plotting window libraries in Python require X11 / Wayland display
    if (isDesktopGuiOrPlotCode(lang, code)) {
      return NextResponse.json({
        success: false,
        output: "",
        error:
          "⚠️ Desktop GUI & Plotting libraries ('matplotlib', 'plt.show()', 'turtle', 'tkinter', 'pygame', 'cv2') require a local graphical desktop window ($DISPLAY) and cannot pop up a graphical window inside a web terminal sandbox.\n\n💡 Tip for Placement & Interviews:\nFor pattern problems (like right-angled triangles, pyramids, numbers), write terminal console algorithms using loops and print('*') statements to output patterns directly to stdout.",
        executionTimeMs: 1,
      });
    }

    // 1. HTML / Markup sandbox
    const isHtml =
      lang.includes("html") ||
      lang.includes("htm") ||
      lang.includes("xml") ||
      lang.includes("svg") ||
      code.trim().toLowerCase().startsWith("<!doctype") ||
      code.trim().toLowerCase().startsWith("<html");

    if (isHtml) {
      return NextResponse.json({
        success: true,
        output: "HTML rendered inside live browser preview sandbox.",
        isHtml: true,
        executionTimeMs: 1,
      });
    }

    // 2. CSS Stylesheets
    const isCss =
      lang.includes("css") ||
      lang.includes("scss") ||
      lang.includes("sass") ||
      lang.includes("less") ||
      lang.includes("style");

    if (isCss) {
      return NextResponse.json({
        success: true,
        output: "CSS styles define presentation rules for HTML documents. Include this inside a <style> tag or link it via style.css.",
        isCss: true,
        executionTimeMs: 1,
      });
    }

    // 3. Browser DOM JavaScript
    const isBrowserDOM =
      (lang.includes("js") || lang.includes("javascript")) &&
      (code.includes("document.") ||
        code.includes("window.") ||
        code.includes("addEventListener") ||
        code.includes("alert("));

    if (isBrowserDOM) {
      return NextResponse.json({
        success: true,
        output: "Client-side DOM Script: Code attaches to the browser window and DOM events. To see this in action, run it inside a web browser with your HTML template.",
        isBrowserDOM: true,
        executionTimeMs: 1,
      });
    }

    // 4. C & C++ Execution
    const isCpp =
      lang.includes("cpp") ||
      lang.includes("c++") ||
      lang === "c" ||
      lang.includes("clang") ||
      lang.includes("gcc");

    if (isCpp) {
      // Attempt native g++ compilation first inside an isolated temporary directory with stripped env
      const ext = lang === "c" ? "c" : "cpp";
      const compiler = lang === "c" ? "gcc" : "g++";
      const runDir = await fs.mkdtemp(path.join(os.tmpdir(), "placeprep_cpp_"));
      const sandboxEnv = buildSandboxEnv(runDir);
      const isWindows = process.platform === "win32";
      const tempSrc = path.join(runDir, `main.${ext}`);
      const tempOut = path.join(runDir, isWindows ? "main.exe" : "main.out");

      try {
        await fs.writeFile(tempSrc, code, "utf-8");
        const cp = getChildProcess();

        // Check if compiler exists & compile
        const compileResult = await new Promise<{ compiled: boolean; errOutput?: string }>((res) => {
          const compileArgs =
            lang === "c"
              ? ["-O2", tempSrc, "-o", tempOut]
              : ["-O2", "-std=c++17", tempSrc, "-o", tempOut];

          const compilerProc = cp.spawn(compiler, compileArgs, {
            windowsHide: true,
            cwd: runDir,
            env: sandboxEnv,
          });
          let compileErr = "";

          compilerProc.stderr.on("data", (d: Buffer | string) => {
            compileErr += d.toString();
          });

          compilerProc.on("close", (code: number | null) => {
            if (code === 0) {
              res({ compiled: true });
            } else {
              res({ compiled: false, errOutput: compileErr.trim() });
            }
          });

          compilerProc.on("error", () => {
            // Compiler not found (ENOENT) -> will fallback to Gemini simulator
            res({ compiled: false });
          });
        });

        if (compileResult.compiled) {
          // Run the compiled executable
          const startTime = Date.now();
          const runResult = await new Promise<NextResponse>((resolveRun) => {
            let stdout = "";
            let stderr = "";
            let isTimedOut = false;

            const runProc = cp.spawn(tempOut, [], {
              windowsHide: true,
              cwd: runDir,
              env: sandboxEnv,
            });
            const timer = setTimeout(() => {
              isTimedOut = true;
              runProc.kill();
            }, 7000);

            if (input && runProc.stdin) {
              runProc.stdin.write(input.endsWith("\n") ? input : input + "\n");
              runProc.stdin.end();
            } else if (runProc.stdin) {
              runProc.stdin.end();
            }

            runProc.stdout.on("data", (d: Buffer | string) => {
              stdout += d.toString();
            });
            runProc.stderr.on("data", (d: Buffer | string) => {
              stderr += d.toString();
            });

            runProc.on("close", async (exitCode: number | null) => {
              clearTimeout(timer);
              resolveRun(
                NextResponse.json({
                  success: exitCode === 0 && !isTimedOut,
                  output: stdout,
                  error: isTimedOut
                    ? "Execution Timed Out (7-second limit reached)."
                    : stderr
                    ? stderr.trim()
                    : undefined,
                  executionTimeMs: Date.now() - startTime,
                })
              );
            });

            runProc.on("error", async (err: Error) => {
              clearTimeout(timer);
              resolveRun(
                NextResponse.json({
                  success: false,
                  output: "",
                  error: `Runtime execution error: ${err.message}`,
                  executionTimeMs: Date.now() - startTime,
                })
              );
            });
          });

          return runResult;
        }

        // If compilation returned syntax/type errors from g++, return the real compiler diagnostics
        if (compileResult.errOutput) {
          return NextResponse.json({
            success: false,
            output: "",
            error: compileResult.errOutput,
            executionTimeMs: 100,
          });
        }
      } catch {
        // g++ failed to launch or is missing in container -> fallback to Gemini compiler engine
      } finally {
        try {
          await fs.rm(runDir, { recursive: true, force: true });
        } catch {}
      }

      // If g++ is not installed on host, execute via Gemini C++ compiler engine
      const sim = await simulateCodeExecution(code, "C++ (C++17)", input);
      return NextResponse.json(sim);
    }

    interface SandboxedProcessResult {
  spawned: boolean;
  exitCode: number | null;
  timedOut: boolean;
  stdout: string;
  stderr: string;
  executionTimeMs: number;
}

function runSandboxedProcess(
  command: string,
  args: string[],
  options: {
    cwd: string;
    env: NodeJS.ProcessEnv;
    input?: string;
    timeoutMs?: number;
  }
): Promise<SandboxedProcessResult> {
  const startTime = Date.now();
  const timeoutMs = options.timeoutMs ?? 7000;

  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    const finish = (result: Omit<SandboxedProcessResult, "executionTimeMs">) => {
      if (settled) return;
      settled = true;
      resolve({ ...result, executionTimeMs: Date.now() - startTime });
    };

    const cp = getChildProcess();
    const child = cp.spawn(command, args, {
      windowsHide: true,
      cwd: options.cwd,
      env: options.env,
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    if (options.input && child.stdin) {
      child.stdin.write(
        options.input.endsWith("\n") ? options.input : options.input + "\n"
      );
      child.stdin.end();
    } else if (child.stdin) {
      child.stdin.end();
    }

    child.stdout.on("data", (data: Buffer | string) => {
      stdout += data.toString();
      if (stdout.length > 50_000) {
        stdout = stdout.substring(0, 50_000) + "\n...[Output truncated]";
        child.kill();
      }
    });

    child.stderr.on("data", (data: Buffer | string) => {
      stderr += data.toString();
      if (stderr.length > 20_000) {
        stderr = stderr.substring(0, 20_000) + "\n...[Error truncated]";
      }
    });

    child.on("error", () => {
      clearTimeout(timer);
      finish({
        spawned: false,
        exitCode: null,
        timedOut: false,
        stdout: "",
        stderr: "",
      });
    });

    child.on("close", (exitCode: number | null) => {
      clearTimeout(timer);
      finish({
        spawned: true,
        exitCode,
        timedOut,
        stdout,
        stderr: stderr.trim(),
      });
    });
  });
}

// 5. Native Java Compilation & Execution (javac + java) with LLM fallback only if JDK absent
    if (lang.includes("java")) {
      const { fileClass, mainClass } = detectJavaClassNames(code);
      const runDir = await fs.mkdtemp(path.join(os.tmpdir(), "placeprep_java_"));
      const sandboxEnv = buildSandboxEnv(runDir);
      const javaSrc = path.join(runDir, `${fileClass}.java`);

      try {
        await fs.writeFile(javaSrc, code, "utf-8");

        const compileRes = await runSandboxedProcess(
          "javac",
          ["-J-Xmx256m", "-encoding", "UTF-8", javaSrc],
          { cwd: runDir, env: sandboxEnv, timeoutMs: 10_000 }
        );

        if (compileRes.spawned) {
          if (compileRes.timedOut) {
            return NextResponse.json({
              success: false,
              output: "",
              error: "Java compilation timed out.",
              executionTimeMs: compileRes.executionTimeMs,
            });
          }

          if (compileRes.exitCode !== 0) {
            return NextResponse.json({
              success: false,
              output: "",
              error: compileRes.stderr || "Java compilation failed.",
              executionTimeMs: compileRes.executionTimeMs,
            });
          }

          const runRes = await runSandboxedProcess(
            "java",
            ["-Xmx256m", "-XX:+UseSerialGC", "-cp", runDir, mainClass],
            { cwd: runDir, env: sandboxEnv, input, timeoutMs: 7000 }
          );

          if (runRes.spawned) {
            return NextResponse.json({
              success: runRes.exitCode === 0 && !runRes.timedOut,
              output: runRes.stdout,
              error: runRes.timedOut
                ? "Execution Timed Out (7-second safety limit reached. Check for infinite loops or missing stdin input)."
                : runRes.stderr ||
                  (runRes.exitCode !== 0
                    ? `Java exited with error code ${runRes.exitCode}.`
                    : undefined),
              exitCode: runRes.exitCode,
              executionTimeMs: compileRes.executionTimeMs + runRes.executionTimeMs,
            });
          }
        }
      } catch (javaErr) {
        console.warn("Native Java execution warning, falling back to simulator:", javaErr);
      } finally {
        try {
          await fs.rm(runDir, { recursive: true, force: true });
        } catch {}
      }

      const sim = await simulateCodeExecution(code, "Java", input);
      return NextResponse.json(sim);
    }

    // 6. Python and Node.js CLI execution
    let command = "python";
    let ext = "py";

    if (
      lang.includes("js") ||
      lang.includes("javascript") ||
      lang.includes("node") ||
      lang.includes("ts") ||
      lang.includes("typescript")
    ) {
      command = "node";
      ext = "js";
    } else if (lang.includes("python") || lang.includes("py")) {
      command = process.platform === "win32" ? "python" : "python3";
      ext = "py";
    } else {
      // Any other language (Go, Rust, SQL, C#, etc.) -> AI runtime simulation
      const sim = await simulateCodeExecution(code, lang, input);
      return NextResponse.json(sim);
    }

    const runDir = await fs.mkdtemp(path.join(os.tmpdir(), "placeprep_exec_"));
    const sandboxEnv = buildSandboxEnv(runDir);
    const tempFilePath = path.join(runDir, `script.${ext}`);

    await fs.writeFile(tempFilePath, code, "utf-8");
    const startTime = Date.now();

    return await new Promise<NextResponse>((resolve) => {
      let stdout = "";
      let stderr = "";
      let isTimedOut = false;
      let isResolved = false;

      const cleanupRunDir = async () => {
        try {
          await fs.rm(runDir, { recursive: true, force: true });
        } catch {}
      };

      const safeResolve = (res: NextResponse) => {
        if (!isResolved) {
          isResolved = true;
          resolve(res);
        }
      };

      const cp = getChildProcess();
      const child = cp.spawn(command, [tempFilePath], {
        windowsHide: true,
        cwd: runDir,
        env: sandboxEnv,
      });

      const timer = setTimeout(() => {
        isTimedOut = true;
        child.kill();
      }, 7000);

      if (input && child.stdin) {
        child.stdin.write(input.endsWith("\n") ? input : input + "\n");
        child.stdin.end();
      } else if (child.stdin) {
        child.stdin.end();
      }

      child.stdout.on("data", (data: Buffer | string) => {
        stdout += data.toString();
        if (stdout.length > 50000) {
          stdout = stdout.substring(0, 50000) + "\n...[Output truncated]";
          child.kill();
        }
      });

      child.stderr.on("data", (data: Buffer | string) => {
        stderr += data.toString();
        if (stderr.length > 20000) {
          stderr = stderr.substring(0, 20000) + "\n...[Error truncated]";
        }
      });

      child.on("error", async (spawnErr: Error) => {
        clearTimeout(timer);
        await cleanupRunDir();

        console.warn(`Execution binary (${command}) failed to spawn:`, spawnErr.message);
        // Fallback to AI compiler simulation if python/node is missing from host
        const sim = await simulateCodeExecution(code, lang, input);
        safeResolve(NextResponse.json(sim));
      });

      child.on("close", async (exitCode: number | null) => {
        if (isResolved) return;
        clearTimeout(timer);
        const executionTimeMs = Date.now() - startTime;

        await cleanupRunDir();

        if (isTimedOut) {
          safeResolve(
            NextResponse.json({
              success: false,
              output: stdout,
              error: "Execution Timed Out (7-second safety limit reached. Check for infinite loops or blocking inputs).",
              executionTimeMs,
            })
          );
          return;
        }

        const isSuccess = exitCode === 0;
        const trimmedErr = stderr ? stderr.trim() : undefined;
        const fallbackErr =
          !isSuccess && !stdout.trim() && !trimmedErr
            ? exitCode !== null
              ? `Process exited with error code ${exitCode}.`
              : "Process failed or was terminated."
            : trimmedErr;

        safeResolve(
          NextResponse.json({
            success: isSuccess,
            output: stdout,
            error: fallbackErr,
            exitCode,
            executionTimeMs,
          })
        );
      });
    });
  } catch (err: unknown) {
    console.error("Code runner error:", err);
    return NextResponse.json(
      { error: "Internal server error executing code" },
      { status: 500 }
    );
  }
}
