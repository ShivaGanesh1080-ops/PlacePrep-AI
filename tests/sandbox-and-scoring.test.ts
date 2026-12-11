import { afterEach, describe, expect, it } from "vitest";
import { buildSandboxEnv, detectJavaClassNames, isDesktopGuiOrPlotCode } from "@/lib/sandbox";
import { evaluateTestAnswers } from "@/lib/test-scoring";

describe("code execution sandbox hardening", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("strips server secrets from child process env", () => {
    process.env.GEMINI_API_KEY = "AIzaSySecretKey";
    process.env.CLOUDFLARE_API_TOKEN = "cf-secret-token";
    process.env.NEXTAUTH_SECRET = "nextauth-super-secret";
    process.env.DATABASE_URL = "postgresql://secret-db";

    const sandboxEnv = buildSandboxEnv("/tmp/placeprep_run_123");

    expect(sandboxEnv.GEMINI_API_KEY).toBeUndefined();
    expect(sandboxEnv.CLOUDFLARE_API_TOKEN).toBeUndefined();
    expect(sandboxEnv.NEXTAUTH_SECRET).toBeUndefined();
    expect(sandboxEnv.DATABASE_URL).toBeUndefined();
    expect(sandboxEnv.HOME).toBe("/tmp/placeprep_run_123");
    expect(sandboxEnv.PYTHONNOUSERSITE).toBe("1");
  });

  it("blocks Python desktop GUI/plotting imports in headless container", () => {
    expect(isDesktopGuiOrPlotCode("python", "import matplotlib.pyplot as plt\nplt.show()")).toBe(true);
    expect(isDesktopGuiOrPlotCode("python3", "for i in range(5): print('*' * i)")).toBe(false);
    expect(isDesktopGuiOrPlotCode("cpp", "int main() { return 0; }")).toBe(false);
  });

  it("detects Java public class and main entrypoint class accurately", () => {
    expect(
      detectJavaClassNames(
        "class Person {}\npublic class Main {\n  public static void main(String[] args) {}\n}"
      )
    ).toEqual({ fileClass: "Main", mainClass: "Main" });

    expect(
      detectJavaClassNames(
        "public class Solution {\n  public static void main(String[] args) {}\n}"
      )
    ).toEqual({ fileClass: "Solution", mainClass: "Solution" });

    expect(detectJavaClassNames("class Demo {\n  void f() {}\n}")).toEqual({
      fileClass: "Demo",
      mainClass: "Demo",
    });
  });
});

describe("aptitude test scoring", () => {
  const keys = [
    { id: "q1", answer: "A" },
    { id: "q2", answer: "C" },
    { id: "q3", answer: "D" },
  ];

  it("scores valid submissions case-insensitively and handles missing questions", () => {
    const result = evaluateTestAnswers(keys, [
      { questionId: "q1", selected: "a" },
      { questionId: "q2", selected: "B" },
      { questionId: "unknown", selected: "A" },
    ]);

    expect(result.correctCount).toBe(1);
    expect(result.totalCount).toBe(3);
    expect(result.evaluatedAnswers[0].isCorrect).toBe(true);
    expect(result.evaluatedAnswers[1].isCorrect).toBe(false);
    expect(result.evaluatedAnswers[2].correctAnswer).toBeNull();
  });

  it("deduplicates repeated questionId entries so scores cannot be inflated", () => {
    const result = evaluateTestAnswers(keys, [
      { questionId: "q1", selected: "A" },
      { questionId: "q1", selected: "A" },
      { questionId: "q1", selected: "A" },
    ]);

    expect(result.correctCount).toBe(1);
    expect(result.totalCount).toBe(1);
  });
});
