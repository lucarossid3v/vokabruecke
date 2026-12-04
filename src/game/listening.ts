import type { WordPair } from "./types";
import { shuffle } from "./engine";
import { pickSimilarIndexes } from "./similarity";

export const CHOICES_COUNT = 4;

// Opzioni di risposta per una carta d'ascolto: la coppia giusta più fino a
// `count - 1` distrattori presi da `pool`. Un distrattore non deve avere lo
// stesso italiano o lo stesso tedesco della coppia giusta (sarebbe una seconda
// risposta valida) né ripetere un altro distrattore. Con `similar` i distrattori
// sono le parole più simili alla risposta giusta, invece che casuali.
export function buildChoices(
  pool: WordPair[],
  pair: WordPair,
  count = CHOICES_COUNT,
  similar = false,
): WordPair[] {
  const seen = new Set([pair.source, pair.target]);
  const distractors: WordPair[] = [];

  const collect = (candidates: WordPair[]): void => {
    for (const candidate of candidates) {
      if (distractors.length >= count - 1) {
        return;
      }
      if (seen.has(candidate.source) || seen.has(candidate.target)) {
        continue;
      }
      seen.add(candidate.source);
      seen.add(candidate.target);
      distractors.push(candidate);
    }
  };

  if (similar) {
    // Si prende un elenco più lungo del necessario: gli scarti dei duplicati non
    // devono lasciare le opzioni a corto.
    const ranked = pickSimilarIndexes(pool, [pair], (count - 1) * 5, { chain: false });
    collect(ranked.map((index) => pool[index]!));
  }
  collect(shuffle(pool));
  return shuffle([pair, ...distractors]);
}
