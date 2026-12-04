import type { WordPair } from "./types";
import { profilesOf } from "./languages";
import { bareNoun, stripArticle } from "./nouns";
import { normalize } from "./normalize";

export type TypedOutcome = "correct" | "partial" | "wrong";

// Risposte accettate per un target: intero, senza le parti tra parentesi, con
// le parentesi tolte ma il contenuto tenuto; per ogni alternativa separata da `/`.
export function acceptedAnswers(target: string, packId?: string): string[] {
  const profile = profilesOf(packId).target;
  const variants = new Set<string>();
  for (const alternative of target.split("/")) {
    variants.add(alternative);
    variants.add(alternative.replace(/\([^)]*\)/g, ""));
    variants.add(alternative.replace(/[()]/g, ""));
  }
  return [...variants]
    .map((variant) => normalize(variant, profile))
    .filter((variant) => variant.length > 0);
}

// Frasi a completamento: la parola giusta, senza badare a maiuscole e dieresi o accenti.
export function checkCloze(input: string, pair: WordPair): "correct" | "wrong" {
  const profile = profilesOf(pair.packId).target;
  const typed = normalize(input, profile);
  return typed.length > 0 && typed === normalize(pair.blank ?? "", profile) ? "correct" : "wrong";
}

// Il plurale ha sempre lo stesso articolo (`die`): si può omettere, ma non sostituire.
export function checkPlural(input: string, pair: WordPair): "correct" | "wrong" {
  const profile = profilesOf(pair.packId).target;
  const prefix = profile.plural ? `${normalize(profile.plural.article, profile)} ` : "";
  const bare = (text: string): string => {
    const clean = normalize(text, profile);
    return prefix && clean.startsWith(prefix) ? clean.slice(prefix.length) : clean;
  };
  const typed = bare(input);
  return typed.length > 0 && typed === bare(pair.target) ? "correct" : "wrong";
}

export function checkTyped(input: string, pair: WordPair): TypedOutcome {
  const profile = profilesOf(pair.packId).target;
  const typed = normalize(input, profile);
  if (typed.length === 0) {
    return "wrong";
  }
  if (acceptedAnswers(pair.target, pair.packId).includes(typed)) {
    return "correct";
  }

  // Sostantivo giusto ma articolo mancante o sbagliato.
  const noun = bareNoun(pair);
  if (noun && stripArticle(typed, profile) === normalize(noun, profile)) {
    return "partial";
  }
  return "wrong";
}
