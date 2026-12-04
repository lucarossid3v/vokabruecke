import type { WordPair } from "./types";
import { t } from "../i18n";
import { pluralSingular } from "./nouns";
import { FALLBACK, type Languages } from "./languages";
import { consoleWarn, type LineWarn } from "./warn";

// Raccolta di parole: una riga `partenza;arrivo`.
export function parsePairs(
  text: string,
  collectionId: string,
  warn: LineWarn = consoleWarn(collectionId),
  languages: Languages = FALLBACK,
): WordPair[] {
  const pairs: WordPair[] = [];

  for (const [index, rawLine] of text.split("\n").entries()) {
    const line = rawLine.trim();
    if (line.length === 0) {
      continue;
    }
    const [source, target] = line.split(";").map((part) => part.trim());
    if (!source || !target) {
      warn(index + 1, t("parse.malformed", { line }));
      continue;
    }
    const pair: WordPair = { source, target, collectionId };
    // Il plurale segue il suo singolare: lo si abbina per posizione, perché lo
    // stesso italiano può comparire su più righe.
    const singular = pluralSingular(pairs[pairs.length - 1], pair, languages);
    if (singular) {
      pair.singular = singular;
    }
    pairs.push(pair);
  }

  return pairs;
}
