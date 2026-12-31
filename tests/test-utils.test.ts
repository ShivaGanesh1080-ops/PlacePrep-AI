import { describe, expect, it } from "vitest";
import { parseQuestionIdsParam, shuffleArray } from "@/lib/test-utils";

describe("aptitude test utilities", () => {
  it("parses comma-separated question IDs cleanly and deduplicates entries", () => {
    expect(parseQuestionIdsParam("q1, q2,q1 , q3")).toEqual(["q1", "q2", "q3"]);
    expect(parseQuestionIdsParam(null)).toEqual([]);
    expect(parseQuestionIdsParam(" , ")).toEqual([]);
  });

  it("caps parsed question ID lists at 25 entries", () => {
    const thirty = Array.from({ length: 30 }, (_, i) => `id_${i}`).join(",");
    const parsed = parseQuestionIdsParam(thirty);
    expect(parsed).toHaveLength(25);
    expect(parsed[0]).toBe("id_0");
    expect(parsed[24]).toBe("id_24");
  });

  it("shuffles arrays without mutating or losing elements", () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const shuffled = shuffleArray(input);

    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(shuffled).toHaveLength(input.length);
    expect([...shuffled].sort((a, b) => a - b)).toEqual(input);
  });
});
