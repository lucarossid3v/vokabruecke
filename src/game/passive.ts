import { consoleWarn, type LineWarn } from "./warn";
import { t } from "../i18n";

export type PassiveItem =
  | { type: "heading"; text: string; sub?: string }
  | { type: "line"; target: string; source: string };

export interface PassiveMeta {
  id: string;
  name: string;
  count: number;
}

// Riga di sezione: `— Titolo —`.
const HEADING = /^[—–-]+\s*(.+?)\s*[—–-]+$/;

// Una riga `tedesco;italiano`. L'intestazione `Tedesco;Italiano` e i campi vuoti in coda
// (`a;b;`) si ignorano; le righe `— … —` sono titoli, non frasi da leggere.
export function parsePassive(
  raw: string,
  source = "passive_listen",
  warn: LineWarn = consoleWarn(source),
): PassiveItem[] {
  const items: PassiveItem[] = [];
  const lines = raw.split(/\r?\n/);
  lines.forEach((line, index) => {
    const fields = line
      .split(";")
      .map((field) => field.trim())
      .filter((field) => field !== "");
    if (fields.length === 0) {
      return;
    }
    if (index === 0 && fields[0].toLowerCase() === "tedesco") {
      return;
    }
    const heading = fields[0].startsWith("—") ? HEADING.exec(fields[0]) : null;
    if (heading) {
      const sub = fields[1] ? HEADING.exec(fields[1])?.[1] : undefined;
      items.push({ type: "heading", text: heading[1], sub });
      return;
    }
    if (fields.length < 2) {
      warn(index + 1, t("parse.noTranslation"));
      return;
    }
    items.push({ type: "line", target: fields[0], source: fields[1] });
  });
  return items;
}

// Titolo dei blocchi di vocaboli: `— Parole nuove —` oppure `— Neue Wörter —;— Parole nuove —`,
// o l'equivalente nelle altre lingue con un profilo.
const NEW_WORDS = /parole nuove|neue wörter|new words|palabras nuevas|nouveaux mots/i;

// Le righe sotto i titoli "Parole nuove" delle liste date, senza doppioni sulla lingua
// d'arrivo (resta la prima): sono le raccolte di parole `da_ascolto_passivo`.
export function passiveNewWords(lists: PassiveItem[][]): { target: string; source: string }[] {
  const words = new Map<string, { target: string; source: string }>();
  for (const items of lists) {
    let inNewWords = false;
    for (const item of items) {
      if (item.type === "heading") {
        inNewWords = NEW_WORDS.test(item.text) || NEW_WORDS.test(item.sub ?? "");
      } else if (inNewWords && !words.has(item.target.toLowerCase())) {
        words.set(item.target.toLowerCase(), { target: item.target, source: item.source });
      }
    }
  }
  return [...words.values()];
}
