import type { WordPair } from "./types";
import { acceptedAnswers } from "./answers";
import { profilesOf } from "./languages";
import { normalize } from "./normalize";
import { bareNoun } from "./nouns";
import type { LanguageProfile } from "./profiles";
import { levenshtein } from "./similarity";
import type { QuizOutcome } from "./quiz";

// Confronto tra quello che il riconoscitore ha trascritto e la risposta attesa.
// Il riconoscitore sbaglia anche a parole giuste (cifre al posto dei numeri,
// articoli persi), quindi il confronto è tollerante: serve a capire se la
// parola è comprensibile, non a giudicare la pronuncia.

export interface SpokenCheck {
  outcome: QuizOutcome;
  // La trascrizione che ha prodotto l'esito migliore, da mostrare all'utente.
  heard: string;
}

// Frase: da questa quota di parole riconosciute l'esito è "quasi".
const PARTIAL_RATIO = 0.75;
// Parole in più ammesse in una frase detta correttamente.
const MAX_EXTRA_WORDS = 1;

function words(text: string, profile: LanguageProfile): string[] {
  return normalize(text, profile)
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(" ")
    .filter((token) => token.length > 0);
}

// Il riconoscitore scrive spesso i numeri in cifre: si riportano in parole.
function tokens(text: string, profile: LanguageProfile): string[] {
  return words(text, profile).flatMap((token) => {
    const number = /^\d+$/.test(token) ? profile.numbers[Number(token)] : undefined;
    return number ? words(number, profile) : [token];
  });
}

function clean(text: string, profile: LanguageProfile): string {
  return tokens(text, profile).join(" ");
}

// Errori di battitura tollerati: nessuno sulle parole brevi, uno ogni 8 lettere.
function tolerance(length: number): number {
  return Math.floor(length / 8);
}

function close(a: string, b: string): boolean {
  return levenshtein(a, b) <= tolerance(Math.max(a.length, b.length));
}

interface Evaluation {
  outcome: QuizOutcome;
  // 0-1: quanto è vicina alla risposta, per scegliere tra le alternative.
  score: number;
}

function evaluateWord(heard: string, pair: WordPair): Evaluation {
  const profile = profilesOf(pair.packId).target;
  const spoken = clean(heard, profile);
  if (spoken.length === 0) {
    return { outcome: "wrong", score: 0 };
  }
  const answers = acceptedAnswers(pair.target, pair.packId);
  if (answers.some((answer) => close(spoken, clean(answer, profile)))) {
    return { outcome: "correct", score: 1 };
  }

  // Sostantivo giusto ma articolo mancante o sbagliato.
  const noun = bareNoun(pair);
  if (noun) {
    const [first, ...rest] = spoken.split(" ");
    const isArticle = profile.articles.some((article) => clean(article, profile) === first);
    if (close(isArticle ? rest.join(" ") : spoken, clean(noun, profile))) {
      return { outcome: "partial", score: 0.5 };
    }
  }
  return { outcome: "wrong", score: 0 };
}

function evaluateSentence(heard: string, pair: WordPair): Evaluation {
  const profile = profilesOf(pair.packId).target;
  const expected = tokens(pair.target, profile);
  const spoken = tokens(heard, profile);
  if (expected.length === 0 || spoken.length === 0) {
    return { outcome: "wrong", score: 0 };
  }

  // Ogni parola sentita vale per una sola parola attesa.
  const available = [...spoken];
  let matched = 0;
  for (const word of expected) {
    const index = available.findIndex((candidate) => close(candidate, word));
    if (index !== -1) {
      available.splice(index, 1);
      matched += 1;
    }
  }

  const ratio = matched / expected.length;
  if (matched === expected.length && available.length <= MAX_EXTRA_WORDS) {
    return { outcome: "correct", score: 1 };
  }
  return { outcome: ratio >= PARTIAL_RATIO ? "partial" : "wrong", score: ratio };
}

const RANK: Record<QuizOutcome, number> = { wrong: 0, partial: 1, correct: 2 };

// `alternatives`: le trascrizioni candidate, dalla più probabile. Vince la migliore;
// a pari esito resta la più probabile.
export function checkSpoken(alternatives: string[], pair: WordPair): SpokenCheck {
  const evaluate = pair.blank !== undefined ? evaluateSentence : evaluateWord;
  let best: SpokenCheck & { score: number } = {
    outcome: "wrong",
    heard: alternatives[0] ?? "",
    score: 0,
  };

  for (const heard of alternatives) {
    const { outcome, score } = evaluate(heard, pair);
    if (RANK[outcome] > RANK[best.outcome] || (outcome === best.outcome && score > best.score)) {
      best = { outcome, heard, score };
    }
  }
  return { outcome: best.outcome, heard: best.heard };
}
