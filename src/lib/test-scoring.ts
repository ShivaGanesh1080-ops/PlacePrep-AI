export interface AnswerSubmission {
  questionId: string;
  selected: string | null;
}

export interface QuestionAnswerKey {
  id: string;
  answer: string;
}

export interface EvaluatedAnswer {
  questionId: string;
  selected: string | null;
  correctAnswer: string | null;
  isCorrect: boolean;
}

/**
 * Evaluates test submissions with questionId deduplication so duplicate
 * question entries cannot artificially inflate scores.
 */
export function evaluateTestAnswers(
  questions: QuestionAnswerKey[],
  answers: AnswerSubmission[]
): {
  correctCount: number;
  totalCount: number;
  evaluatedAnswers: EvaluatedAnswer[];
} {
  const questionMap = new Map(questions.map((q) => [q.id, q]));
  const seenQuestionIds = new Set<string>();
  const evaluatedAnswers: EvaluatedAnswer[] = [];
  let correctCount = 0;

  for (const userAns of answers) {
    if (!userAns?.questionId || seenQuestionIds.has(userAns.questionId)) {
      continue;
    }
    seenQuestionIds.add(userAns.questionId);

    const q = questionMap.get(userAns.questionId);
    const normalizedSelected = userAns.selected?.trim().toUpperCase() || null;
    const isCorrect = Boolean(
      q && normalizedSelected && normalizedSelected === q.answer.trim().toUpperCase()
    );

    if (isCorrect) correctCount++;

    evaluatedAnswers.push({
      questionId: userAns.questionId,
      selected: userAns.selected ?? null,
      correctAnswer: q?.answer || null,
      isCorrect,
    });
  }

  return {
    correctCount,
    totalCount: evaluatedAnswers.length,
    evaluatedAnswers,
  };
}
