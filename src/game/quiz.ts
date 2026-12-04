import type { GameResult, WordPair } from "./types";
import { getMatched, getMistakes, shuffle } from "./engine";

// Quiz a carte (der/die/das, digitazione): una coppia alla volta. Una risposta
// non corretta rimette la coppia in coda poco più avanti, e il round finisce
// solo quando ogni coppia è stata indovinata almeno una volta.

export const QUIZ_ROUND_SIZE = 20;
const RETRY_GAP = 3;

export type QuizOutcome = "correct" | "partial" | "wrong";

export interface QuizState {
  pairs: WordPair[];
  queue: number[];
  score: number;
  mistakes: Map<number, number>;
  matched: Set<number>;
}

export function createQuiz(pairs: WordPair[], roundSize = QUIZ_ROUND_SIZE): QuizState {
  const chosen = shuffle(pairs).slice(0, roundSize);
  return {
    pairs: chosen,
    queue: chosen.map((_, index) => index),
    score: 0,
    mistakes: new Map(),
    matched: new Set(),
  };
}

export function currentPair(state: QuizState): WordPair | null {
  const index = state.queue[0];
  return index === undefined ? null : state.pairs[index]!;
}

// Ritorna true quando il round è finito.
export function answerQuiz(state: QuizState, outcome: QuizOutcome): boolean {
  const index = state.queue.shift();
  if (index === undefined) {
    return true;
  }

  if (outcome === "correct") {
    state.score += 1;
    state.matched.add(index);
  } else {
    if (outcome === "wrong") {
      state.score -= 1;
    }
    state.mistakes.set(index, (state.mistakes.get(index) ?? 0) + 1);
    state.queue.splice(Math.min(RETRY_GAP, state.queue.length), 0, index);
  }

  return state.queue.length === 0;
}

export function buildQuizResult(state: QuizState): GameResult {
  return {
    reason: "completed",
    score: state.score,
    mistakes: getMistakes(state),
    matched: getMatched(state),
  };
}
