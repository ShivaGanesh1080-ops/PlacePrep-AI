/**
 * Unbiased Fisher-Yates shuffle (does not mutate the original array).
 */
export function shuffleArray<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Parses comma-separated question IDs safely for launching custom synthesized tests.
 */
export function parseQuestionIdsParam(raw: string | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
    }
    if (seen.size >= 25) break;
  }
  return Array.from(seen);
}
