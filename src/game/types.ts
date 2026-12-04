// Un termine della frase nella lingua d'arrivo, con la traduzione in quella di partenza.
export interface GlossEntry {
  term: string;
  translation: string;
}

export interface WordPair {
  source: string;
  target: string;
  // Pacchetto e raccolta di provenienza: identificano la coppia nei progressi salvati.
  packId?: string;
  collectionId?: string;
  // Solo per le righe "(plurale)": il singolare tedesco con articolo.
  singular?: string;
  // Solo per le frasi: la parola tedesca da completare (la lacuna).
  blank?: string;
  // Solo per le frasi: i termini della frase tedesca con la traduzione, se il file li ha.
  gloss?: GlossEntry[];
  // Solo per i casi: il caso della forma da scegliere (la lacuna è in `blank`)
  // e, se c'è, il perché ("mit + Dativ").
  grammarCase?: GrammarCase;
  caseHint?: string;
}

export type GrammarCase = "N" | "A" | "D";

// Partenza → arrivo, arrivo → partenza o mista.
export type Direction = "forward" | "backward" | "mixed";

export type GameMode =
  "match" | "articles" | "cases" | "typing" | "listening" | "plurals" | "cloze" | "speaking";

export interface GameOptions {
  mode: GameMode;
  direction: Direction;
  repeat: boolean;
  timed: boolean;
  // Parole simili sul tabellone e tra le opzioni: più difficile.
  similar: boolean;
  // Solo le ultime N coppie della raccolta (le ultime aggiunte al file).
  last?: number;
}

export interface MistakeEntry {
  pair: WordPair;
  count: number;
}

export interface GameResult {
  reason: "completed" | "timeout";
  score: number;
  mistakes: MistakeEntry[];
  // Coppie abbinate almeno una volta durante la partita.
  matched: WordPair[];
}

export interface CollectionMeta {
  id: string;
  name: string;
}
