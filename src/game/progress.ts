import type { GameResult, GrammarCase, WordPair } from "./types";

// Ripetizione spaziata a scatole (Leitner). Ogni coppia vista almeno una volta
// ha una scatola (0-5) e una scadenza; più la scatola è alta, più il ripasso è
// diluito nel tempo. I progressi stanno in localStorage, quindi sono legati al
// browser e all'origine (localhost:5173 e l'IP di rete locale sono separati).

const STORAGE_KEY = "vokabruecke:progress:v2";
// La v1 non aveva il pacchetto. Dopo la migrazione resta dov'è, come copia di sicurezza.
const LEGACY_KEY = "vokabruecke:progress:v1";
const EXPORT_FORMAT = "vokabruecke-progress";
const DAY_MS = 24 * 60 * 60 * 1000;
// Giorni di attesa per scatola: 0 = da ripassare subito (dopo un errore).
const BOX_DAYS = [0, 1, 3, 7, 14, 30];
const MAX_BOX = BOX_DAYS.length - 1;

export const MAX_REVIEW_PAIRS = 20;

interface ProgressEntry {
  packId: string;
  collectionId: string;
  source: string;
  target: string;
  // Solo per le righe "(plurale)": serve a rigiocarle dal ripasso del giorno.
  singular?: string;
  // Solo per le frasi: la lacuna, per rigiocarle dal ripasso del giorno.
  blank?: string;
  // Solo per i casi: caso e motivo, per rigiocarli dal ripasso del giorno.
  grammarCase?: GrammarCase;
  caseHint?: string;
  box: number;
  due: number;
}

type ProgressMap = Record<string, ProgressEntry>;

// Dove stanno oggi le coppie di una raccolta identificata come nella v1.
export type LegacyResolver = (oldId: string) => { packId: string; collectionId: string };

function keyOf(pair: WordPair): string {
  return [pair.packId ?? "", pair.collectionId ?? "", pair.source, pair.target].join("\t");
}

function isEntry(value: unknown): value is ProgressEntry {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.packId === "string" &&
    typeof entry.collectionId === "string" &&
    typeof entry.source === "string" &&
    typeof entry.target === "string" &&
    (entry.singular === undefined || typeof entry.singular === "string") &&
    (entry.blank === undefined || typeof entry.blank === "string") &&
    (entry.grammarCase === undefined || ["N", "A", "D"].includes(entry.grammarCase as string)) &&
    (entry.caseHint === undefined || typeof entry.caseHint === "string") &&
    typeof entry.box === "number" &&
    typeof entry.due === "number"
  );
}

function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    // Storage non disponibile o JSON corrotto: si riparte senza progressi.
    return null;
  }
}

// Le voci valide, rimesse sotto la chiave calcolata dai loro campi.
function toProgress(values: unknown[]): ProgressMap {
  const result: ProgressMap = {};
  for (const value of values) {
    if (isEntry(value)) {
      result[keyOf(value)] = value;
    }
  }
  return result;
}

function loadProgress(): ProgressMap {
  const parsed = readJson(STORAGE_KEY);
  return typeof parsed === "object" && parsed !== null ? toProgress(Object.values(parsed)) : {};
}

// Voci v1 (`levelId`) riscritte come v2, con la stessa scatola e la stessa scadenza.
function fromV1(values: unknown[], resolve: LegacyResolver): ProgressMap {
  return toProgress(
    values.map((value) => {
      if (typeof value !== "object" || value === null) {
        return value;
      }
      const { levelId, ...rest } = value as Record<string, unknown>;
      return typeof levelId === "string" ? { ...rest, ...resolve(levelId) } : value;
    }),
  );
}

// Una sola volta: se la v2 esiste già non si tocca niente.
export function migrateProgress(resolve: LegacyResolver): void {
  try {
    if (localStorage.getItem(STORAGE_KEY) !== null) {
      return;
    }
  } catch {
    return;
  }
  const legacy = readJson(LEGACY_KEY);
  if (typeof legacy === "object" && legacy !== null) {
    saveProgress(fromV1(Object.values(legacy), resolve));
  }
}

// Le voci rimaste senza pacchetto (`legacy`, col vecchio id della v1 in `collectionId`) passano
// al pacchetto che ora ha la raccolta. Se la coppia c'è già lì, vince quella. Restituisce
// quante voci ha riassegnato.
export function reassignLegacy(resolve: LegacyResolver): number {
  const progress = loadProgress();
  let moved = 0;
  for (const [key, entry] of Object.entries(progress)) {
    if (entry.packId !== "legacy") {
      continue;
    }
    const target = resolve(entry.collectionId);
    if (target.packId === "legacy") {
      continue;
    }
    const next = { ...entry, ...target };
    delete progress[key];
    progress[keyOf(next)] ??= next;
    moved++;
  }
  return moved > 0 && saveProgress(progress) ? moved : 0;
}

export function exportProgress(now = new Date()): string {
  return JSON.stringify(
    {
      format: EXPORT_FORMAT,
      version: 2,
      exportedAt: now.toISOString(),
      entries: Object.values(loadProgress()),
    },
    null,
    2,
  );
}

// Unisce un file esportato (o il contenuto grezzo della v1) ai progressi: sulla stessa coppia
// vince il file. Restituisce quante voci ha letto, null se non è un file di progressi.
export function importProgress(text: string, resolve: LegacyResolver): number | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) {
    return null;
  }
  const file = parsed as Record<string, unknown>;
  const imported =
    file.format === EXPORT_FORMAT
      ? file.version === 2 && Array.isArray(file.entries)
        ? toProgress(file.entries)
        : {}
      : fromV1(Object.values(file), resolve);
  const count = Object.keys(imported).length;
  if (count === 0) {
    return null;
  }
  return saveProgress({ ...loadProgress(), ...imported }) ? count : null;
}

function saveProgress(progress: ProgressMap): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch {
    console.warn("Impossibile salvare i progressi (localStorage non disponibile).");
    return false;
  }
}

export interface RecordOptions {
  // false: le coppie sbagliate restano dove sono invece di tornare alla scatola 0
  // (il parlato dipende dal riconoscitore, che a volte sbaglia).
  demote?: boolean;
}

// Una coppia sbagliata torna alla scatola 0; una abbinata senza errori sale di una.
// Le coppie non toccate nella partita restano come sono.
export function recordResult(
  result: GameResult,
  now = Date.now(),
  { demote = true }: RecordOptions = {},
): void {
  const progress = loadProgress();
  const mistaken = new Set(result.mistakes.map(({ pair }) => keyOf(pair)));

  const update = (pair: WordPair, correct: boolean): void => {
    if (!pair.packId || !pair.collectionId) {
      return;
    }
    const key = keyOf(pair);
    const previous = progress[key];
    const box = correct ? Math.min(MAX_BOX, (previous?.box ?? 0) + 1) : 0;
    progress[key] = {
      packId: pair.packId,
      collectionId: pair.collectionId,
      source: pair.source,
      target: pair.target,
      singular: pair.singular,
      blank: pair.blank,
      grammarCase: pair.grammarCase,
      caseHint: pair.caseHint,
      box,
      due: now + BOX_DAYS[box]! * DAY_MS,
    };
  };

  if (demote) {
    for (const { pair } of result.mistakes) {
      update(pair, false);
    }
  }
  for (const pair of result.matched) {
    if (!mistaken.has(keyOf(pair))) {
      update(pair, true);
    }
  }

  saveProgress(progress);
}

export type PairFilter = (pair: WordPair) => boolean;

function dueEntries(now: number, filter?: PairFilter): ProgressEntry[] {
  return Object.values(loadProgress())
    .filter((entry) => entry.due <= now && (!filter || filter(entry)))
    .sort((a, b) => a.due - b.due);
}

export function countDue(now = Date.now(), filter?: PairFilter): number {
  return dueEntries(now, filter).length;
}

// Coppie in scadenza per raccolta (id globale `<pacchetto>:<raccolta>`), con una sola lettura dei progressi.
export function countDueByCollection(now = Date.now(), filter?: PairFilter): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of dueEntries(now, filter)) {
    const id = `${entry.packId}:${entry.collectionId}`;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

// Coppie in scadenza, le più in ritardo per prime, da tutte le raccolte giocate.
export function getDuePairs(
  now = Date.now(),
  max = MAX_REVIEW_PAIRS,
  filter?: PairFilter,
): WordPair[] {
  return dueEntries(now, filter)
    .slice(0, max)
    .map(({ packId, collectionId, source, target, singular, blank, grammarCase, caseHint }) => ({
      packId,
      collectionId,
      source,
      target,
      singular,
      blank,
      grammarCase,
      caseHint,
    }));
}
