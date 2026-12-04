import type { GlossEntry, WordPair } from "./types";
import { t } from "../i18n";
import { consoleWarn, type LineWarn } from "./warn";

// File frasi: una riga per frase, `italiano;tedesco;parola da completare` e, se
// c'è, un quarto campo col glossario: `termine=traduzione|termine=traduzione`.
// La parola deve comparire nella frase tedesca, e quella è la lacuna dell'esercizio.
// I termini del glossario devono comparire interi nella frase; un verbo separabile
// si scrive coi due pezzi divisi da "…" (`starte … neu=riavvio`) e si cerca ogni pezzo.

export const BLANK_MARK = "_____";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// La parola va cercata intera: "Tag" non è dentro "Arbeitstag".
function blankPattern(blank: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(blank)}(?![\\p{L}\\p{N}])`, "iu");
}

// La frase tedesca con la lacuna al posto della parola; null se la parola non c'è.
export function maskSentence(target: string, blank: string): string | null {
  const pattern = blankPattern(blank);
  return pattern.test(target) ? target.replace(pattern, BLANK_MARK) : null;
}

// La frase divisa attorno alla lacuna, per evidenziare la parola dopo la risposta.
export function splitSentence(target: string, blank: string): [string, string, string] | null {
  const match = blankPattern(blank).exec(target);
  if (!match) {
    return null;
  }
  const end = match.index + match[0].length;
  return [target.slice(0, match.index), match[0], target.slice(end)];
}

function parseGloss(raw: string, target: string, warn: (message: string) => void): GlossEntry[] {
  const gloss: GlossEntry[] = [];
  for (const item of raw.split("|")) {
    const separator = item.indexOf("=");
    const term = item.slice(0, separator).trim();
    const translation = item.slice(separator + 1).trim();
    const parts = term.split("…").map((part) => part.trim());
    if (
      separator < 0 ||
      !term ||
      !translation ||
      parts.some((part) => !part || maskSentence(target, part) === null)
    ) {
      warn(t("parse.gloss", { item: item.trim(), sentence: target }));
      continue;
    }
    gloss.push({ term, translation });
  }
  return gloss;
}

export function parseSentences(
  text: string,
  collectionId: string,
  warn: LineWarn = consoleWarn(collectionId),
): WordPair[] {
  const pairs: WordPair[] = [];

  for (const [index, line] of text.split("\n").entries()) {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      continue;
    }
    const [source, target, blank, glossRaw] = trimmed.split(";").map((part) => part.trim());
    if (!source || !target || !blank) {
      warn(index + 1, t("parse.malformed", { line: trimmed }));
      continue;
    }
    if (maskSentence(target, blank) === null) {
      warn(index + 1, t("parse.wordNotInSentence", { word: blank, line: trimmed }));
      continue;
    }
    const pair: WordPair = { source, target, collectionId, blank };
    if (glossRaw) {
      const gloss = parseGloss(glossRaw, target, (message) => warn(index + 1, message));
      if (gloss.length > 0) {
        pair.gloss = gloss;
      }
    }
    pairs.push(pair);
  }

  return pairs;
}
