import type { GameMode, WordPair } from "./types";
import { languagesOf, profilesFor, profilesOf, type Languages } from "./languages";
import type { LanguageProfile } from "./profiles";
import { t } from "../i18n";

export interface Noun {
  article: string;
  noun: string;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Un articolo all'inizio del testo: seguito da spazio, o attaccato se è un'elisione (`l'eau`).
function articlePattern(articles: string[]): RegExp | null {
  if (articles.length === 0) {
    return null;
  }
  const alternatives = articles.map((article) =>
    article.endsWith("'")
      ? `${escapeRegExp(article.slice(0, -1))}['’]\\s*`
      : `${escapeRegExp(article)}\\s+`,
  );
  return new RegExp(`^(?:${alternatives.join("|")})`, "i");
}

// Il testo senza l'articolo iniziale, se ce l'ha.
export function stripArticle(text: string, profile: LanguageProfile): string {
  const pattern = articlePattern(profile.articles);
  return pattern ? text.replace(pattern, "") : text;
}

// Il sostantivo senza articolo, solo se la riga è "pulita": ha un articolo, non è un
// plurale e non ha varianti tra parentesi o con `/`.
export function bareNoun(
  pair: WordPair,
  languages: Languages = languagesOf(pair.packId),
): string | null {
  const { source, target } = profilesFor(languages);
  if (pair.source.toLowerCase().includes(source.pluralMarker) || /[()/]/.test(pair.target)) {
    return null;
  }
  const text = pair.target.trim();
  const noun = stripArticle(text, target).trim();
  return noun && noun !== text ? noun : null;
}

// L'articolo di un sostantivo "pulito", in qualunque lingua con articoli.
export function articleOf(pair: WordPair): string | null {
  const noun = bareNoun(pair);
  const text = pair.target.trim();
  return noun ? text.slice(0, text.length - noun.length).trim() : null;
}

// L'invito a mettere anche l'articolo; vuoto se la risposta non ne ha.
export function articleHint(pair: WordPair, action: "write" | "say"): string {
  if (!bareNoun(pair)) {
    return "";
  }
  const gender = profilesOf(pair.packId).target.gender;
  const hint = t(action === "write" ? "quiz.writeArticle" : "quiz.sayArticle");
  return gender ? `${hint} (${gender.articles.join(", ")})` : hint;
}

// Un sostantivo con articolo "pulito" in una lingua con il genere da indovinare: esclude i
// plurali (in tedesco sempre `die`, non aiutano a imparare il genere).
export function parseNoun(
  pair: WordPair,
  languages: Languages = languagesOf(pair.packId),
): Noun | null {
  const gender = profilesFor(languages).target.gender;
  const noun = gender ? bareNoun(pair, languages) : null;
  if (!gender || !noun) {
    return null;
  }
  const text = pair.target.trim();
  const article = text
    .slice(0, text.length - noun.length)
    .trim()
    .toLowerCase();
  return gender.articles.includes(article) ? { article, noun } : null;
}

export function isArticleNoun(pair: WordPair): boolean {
  return parseNoun(pair) !== null;
}

// Se `row` è la riga del plurale del sostantivo `previous` (che la precede nel file)
// restituisce il singolare con articolo, altrimenti null. Le righe con parentesi o `/`
// nel singolare o nel plurale non sono giocabili.
export function pluralSingular(
  previous: WordPair | undefined,
  row: WordPair,
  languages: Languages = languagesOf(row.packId),
): string | null {
  const { source, target } = profilesFor(languages);
  if (!target.plural) {
    return null;
  }
  const marked = new RegExp(`^(.*?)\\s*\\(${source.pluralMarker}\\)\\s*$`, "i").exec(row.source);
  if (!marked || !previous || previous.source !== marked[1]) {
    return null;
  }
  const cleanPlural = new RegExp(`^${escapeRegExp(target.plural.article)}\\s+[^()/]+$`, "i");
  if (!parseNoun(previous, languages) || !cleanPlural.test(row.target.trim())) {
    return null;
  }
  return previous.target.trim();
}

export function isPluralPair(pair: WordPair): boolean {
  return pair.singular !== undefined;
}

// Vero se la lingua d'arrivo ha quello che la modalità richiede: le altre valgono per tutte.
// "casa (plurale)" → "casa".
export function stripPluralMarker(pair: WordPair): string {
  const marker = profilesOf(pair.packId).source.pluralMarker;
  return pair.source.replace(new RegExp(`\\s*\\(${marker}\\)\\s*$`, "i"), "");
}

export function modeSupported(mode: GameMode, target: LanguageProfile): boolean {
  if (mode === "articles") {
    return target.gender !== undefined;
  }
  if (mode === "plurals") {
    return target.plural !== undefined;
  }
  if (mode === "cases") {
    return target.cases !== undefined;
  }
  return true;
}

// Vero se la coppia si può giocare nella modalità data.
export function supportsMode(mode: GameMode, pair: WordPair): boolean {
  // Il parlato gioca sia le parole sia le frasi.
  if (mode === "speaking") {
    return true;
  }
  // I casi hanno una modalità loro e restano fuori dalle altre.
  if (mode === "cases") {
    return pair.grammarCase !== undefined;
  }
  if (pair.grammarCase !== undefined) {
    return false;
  }
  // Le frasi si giocano solo a completamento, e quella modalità solo con le frasi.
  if (mode === "cloze") {
    return pair.blank !== undefined;
  }
  if (pair.blank !== undefined) {
    return false;
  }
  if (mode === "articles") {
    return isArticleNoun(pair);
  }
  if (mode === "plurals") {
    return isPluralPair(pair);
  }
  return true;
}
