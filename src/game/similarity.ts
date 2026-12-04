import type { WordPair } from "./types";
import { profilesOf } from "./languages";
import { normalize } from "./normalize";
import { bareNoun, parseNoun } from "./nouns";
import type { LanguageProfile } from "./profiles";

// Somiglianza tra coppie, per i tabelloni e le opzioni "difficili": parole che
// si assomigliano (stesso inizio o finale, poche lettere di differenza, stesso
// genere) si confondono più facilmente di parole prese a caso.

interface Features {
  target: string;
  source: string;
  article: string | null;
}

const features = new WeakMap<WordPair, Features>();

function clean(text: string, profile: LanguageProfile): string {
  return normalize(text.replace(/\([^)]*\)/g, " "), profile);
}

function featuresOf(pair: WordPair): Features {
  let cached = features.get(pair);
  if (!cached) {
    const profiles = profilesOf(pair.packId);
    cached = {
      target: clean(bareNoun(pair) ?? pair.target, profiles.target),
      source: clean(pair.source, profiles.source),
      article: parseNoun(pair)?.article ?? null,
    };
    features.set(pair, cached);
  }
  return cached;
}

export function levenshtein(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + cost);
    }
    previous = current;
  }
  return previous[b.length]!;
}

function commonLength(a: string, b: string, fromEnd: boolean): number {
  const limit = Math.min(a.length, b.length);
  let length = 0;
  while (
    length < limit &&
    (fromEnd ? a[a.length - 1 - length] === b[b.length - 1 - length] : a[length] === b[length])
  ) {
    length++;
  }
  return length;
}

// Circa da 0 (niente in comune) a 1,55 (quasi uguali).
function stringSimilarity(a: string, b: string): number {
  const maxLength = Math.max(a.length, b.length);
  if (maxLength === 0) {
    return 0;
  }
  const base = 1 - levenshtein(a, b) / maxLength;
  return (
    base +
    Math.min(commonLength(a, b, false), 4) * 0.1 +
    Math.min(commonLength(a, b, true), 3) * 0.05
  );
}

const SOURCE_WEIGHT = 0.5;
const SAME_ARTICLE_BONUS = 0.3;

export function pairSimilarity(a: WordPair, b: WordPair): number {
  const fa = featuresOf(a);
  const fb = featuresOf(b);
  return (
    stringSimilarity(fa.target, fb.target) +
    SOURCE_WEIGHT * stringSimilarity(fa.source, fb.source) +
    (fa.article !== null && fa.article === fb.article ? SAME_ARTICLE_BONUS : 0)
  );
}

// Nelle raccolte molto grandi (migliaia di righe) si valuta solo un
// campione: il confronto di tutte le coppie rallenterebbe la partita, e un
// gruppo di quasi-duplicati ("Festival", "Festivals") non sarebbe utile.
const MAX_CANDIDATES = 400;

function sampleIndexes(length: number, max: number): number[] {
  const indexes = Array.from({ length }, (_, i) => i);
  if (length <= max) {
    return indexes;
  }
  for (let i = 0; i < max; i++) {
    const j = i + Math.floor(Math.random() * (length - i));
    [indexes[i], indexes[j]] = [indexes[j]!, indexes[i]!];
  }
  return indexes.slice(0, max);
}

// Un po' di rumore: a parità di somiglianza la scelta varia da una partita
// all'altra, e il tabellone non è sempre lo stesso.
const NOISE = 0.15;

// Indici (in `candidates`) di `count` coppie scelte tra le più simili alle
// `anchors`. Senza ancore si parte da una coppia a caso e si costruisce il
// gruppo a partire da quella. Ogni coppia scelta diventa un'ancora per le
// successive, così il gruppo resta coeso.
//
// Con `chain: false` le coppie scelte non diventano ancore: sono tutte le più
// simili alle sole `anchors` (utile per le opzioni di una domanda).
export function pickSimilarIndexes(
  candidates: WordPair[],
  anchors: WordPair[],
  count: number,
  { chain = true }: { chain?: boolean } = {},
): number[] {
  const chosen: number[] = [];
  const taken = new Set<number>();
  const references = [...anchors];
  const target = Math.min(count, candidates.length);
  const considered = sampleIndexes(candidates.length, MAX_CANDIDATES);

  if (references.length === 0 && target > 0) {
    const seed = considered[Math.floor(Math.random() * considered.length)]!;
    chosen.push(seed);
    taken.add(seed);
    references.push(candidates[seed]!);
  }

  while (chosen.length < target) {
    let best = -1;
    let bestScore = -Infinity;
    for (const i of considered) {
      if (taken.has(i)) {
        continue;
      }
      let score = 0;
      for (const reference of references) {
        score = Math.max(score, pairSimilarity(candidates[i]!, reference));
      }
      score += Math.random() * NOISE;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    chosen.push(best);
    taken.add(best);
    if (chain) {
      references.push(candidates[best]!);
    }
  }
  return chosen;
}
