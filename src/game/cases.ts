import type { GrammarCase, WordPair } from "./types";
import { t } from "../i18n";
import { de, type Paradigm } from "./profiles";
import { maskSentence } from "./sentences";
import { consoleWarn, type LineWarn } from "./warn";

// File casi: una riga per frase, `italiano;tedesco;forma;caso;motivo`. La forma
// (articolo o pronome) deve comparire nella frase tedesca ed è la lacuna; il caso
// è N, A o D; il motivo è facoltativo ("mit + Dativ").

// Le regole sono quelle del profilo: oggi solo il tedesco ha i casi.
const RULES = de.cases!;

export const CASE_NAMES = RULES.names;

const ARTICLE_PARADIGMS = RULES.articleGroups.map(({ paradigm }) => paradigm);
const PRONOUNS = RULES.pronouns;

function inCase(paradigms: Paradigm[], form: string, grammarCase: GrammarCase): boolean {
  return paradigms.some((paradigm) => paradigm[grammarCase].includes(form));
}

// La forma è ammessa nel caso dato, per un articolo o per un pronome.
export function isFormInCase(form: string, grammarCase: GrammarCase): boolean {
  const lower = form.toLowerCase();
  return inCase(ARTICLE_PARADIGMS, lower, grammarCase) || inCase(PRONOUNS, lower, grammarCase);
}

// I pulsanti da mostrare per una lacuna: gli articoli sempre nella loro famiglia
// (ordine fisso); i pronomi sono le forme dei paradigmi che contengono la forma
// (`ihm` → er, ihn, ihm, es), così nessun pulsante è fuori luogo.
export function caseChoices(blank: string): string[] {
  const form = blank.toLowerCase();
  const group = RULES.articleGroups.find(({ buttons }) => buttons.includes(form));
  if (group) {
    return group.buttons;
  }
  const choices: string[] = [];
  const add = (paradigm: Paradigm | undefined): void => {
    for (const candidate of paradigm ? [...paradigm.N, ...paradigm.A, ...paradigm.D] : []) {
      if (!choices.includes(candidate)) {
        choices.push(candidate);
      }
    }
  };
  const matching: number[] = [];
  PRONOUNS.forEach((paradigm, index) => {
    if ([...paradigm.N, ...paradigm.A, ...paradigm.D].includes(form)) {
      matching.push(index);
      add(paradigm);
    }
  });
  // Con meno di 3 forme (wir/uns, ihr/euch) la scelta sarebbe banale: si aggiunge
  // il paradigma vicino.
  if (choices.length < 3 && matching.length > 0) {
    const index = matching[0]!;
    add(PRONOUNS[index + 1] ?? PRONOUNS[index - 1]);
  }
  return choices;
}

export function parseCases(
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
    const [source, target, blank, grammarCase, caseHint] = trimmed
      .split(";")
      .map((part) => part.trim());
    if (!source || !target || !blank || !grammarCase) {
      warn(index + 1, t("parse.malformed", { line: trimmed }));
      continue;
    }
    if (grammarCase !== "N" && grammarCase !== "A" && grammarCase !== "D") {
      warn(index + 1, t("parse.invalidCase", { line: trimmed }));
      continue;
    }
    if (maskSentence(target, blank) === null) {
      warn(index + 1, t("parse.formNotInSentence", { form: blank, line: trimmed }));
      continue;
    }
    if (!isFormInCase(blank, grammarCase)) {
      const caseName = CASE_NAMES[grammarCase];
      warn(index + 1, t("parse.formNotInCase", { form: blank, case: caseName, line: trimmed }));
      continue;
    }
    pairs.push({
      source,
      target,
      collectionId,
      blank,
      grammarCase,
      ...(caseHint ? { caseHint } : {}),
    });
  }

  return pairs;
}
