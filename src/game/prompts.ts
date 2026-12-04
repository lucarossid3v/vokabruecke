// I prompt per generare i contenuti con un'AI qualsiasi. I testi (in inglese) stanno in
// `templates/prompts/`, usati anche dalla documentazione e dalla skill `create-pack`.

import { primaryLanguage, profileFor } from "./profiles";
import type { SectionType } from "./pack";

export const PROMPT_IDS = [
  "words",
  "sentences",
  "sentences-easy",
  "passive",
  "cases",
  "reference",
] as const;

export type PromptId = (typeof PROMPT_IDS)[number];

export const PROMPT_SECTIONS: Record<
  PromptId,
  { type: SectionType; folder: string; extension: string; easy?: boolean }
> = {
  words: { type: "words", folder: "words", extension: ".txt" },
  sentences: { type: "sentences", folder: "sentences", extension: ".txt" },
  "sentences-easy": { type: "sentences", folder: "sentences", extension: ".txt", easy: true },
  passive: { type: "passive", folder: "passive_listen", extension: ".csv" },
  cases: { type: "cases", folder: "cases", extension: ".txt" },
  reference: { type: "reference", folder: "reference", extension: ".md" },
};

export interface PromptParams {
  // Codici BCP-47.
  source: string;
  target: string;
  level: string;
  topic: string;
  count: number;
}

const templates = import.meta.glob("/templates/prompts/*.txt", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

// I casi solo dove il profilo d'arrivo li ha.
export function promptsFor(target: string): PromptId[] {
  return PROMPT_IDS.filter((id) => id !== "cases" || profileFor(target).cases !== undefined);
}

const englishName = (code: string): string =>
  new Intl.DisplayNames("en", { type: "language" }).of(code) ?? code;

// `where` limita la regola a una parte del file (i blocchi di vocaboli dell'ascolto).
function articleRule(target: string, where = ""): string {
  const { articles, gender, nounExample } = profileFor(target);
  if (articles.length === 0 || !nounExample) {
    return "";
  }
  const which = gender ? ` (${gender.articles.join(", ")})` : "";
  const name = englishName(primaryLanguage(target));
  return `- ${where ? `${where}, write` : "Write"} every ${name} noun that takes an article with its article${which}, for example "${nounExample}".`;
}

function pluralRule(source: string, target: string): string {
  const { plural } = profileFor(target);
  if (!plural) {
    return "";
  }
  const marker = profileFor(source).pluralMarker;
  return `- For the common countable nouns, add the plural on the line IMMEDIATELY after the singular: the same ${englishName(source)} text followed by " (${marker})", then the plural with "${plural.article}". Example:
<noun in ${englishName(source)}>;<singular with article>
<noun in ${englishName(source)}> (${marker});${plural.article} <plural>
  Plural lines do not count towards the number of entries.`;
}

function newWordsTitle(source: string, target: string): string {
  const targetTitle = profileFor(target).newWordsTitle ?? "New words";
  const sourceTitle = profileFor(source).newWordsTitle;
  return `— ${targetTitle} —${sourceTitle ? `;— ${sourceTitle} —` : ""}`;
}

export function buildPrompt(id: PromptId, params: PromptParams): string {
  const { source, target } = params;
  const values: Record<string, string> = {
    sourceLanguage: englishName(source),
    targetLanguage: englishName(target),
    level: params.level,
    topic: params.topic.trim() || "everyday life",
    count: String(params.count),
    articleRule: articleRule(target, id === "passive" ? "In the new-words blocks" : ""),
    pluralRule: id === "words" ? pluralRule(source, target) : "",
    newWordsTitle: newWordsTitle(source, target),
  };
  // Le regole vuote non lasciano righe bianche doppie.
  return templates[`/templates/prompts/${id}.txt`]!.replace(
    /\{\{(\w+)\}\}/g,
    (match, name: string) => values[name] ?? match,
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
