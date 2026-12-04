import type { Direction, GameOptions, MistakeEntry, WordPair } from "./types";
import { pickSimilarIndexes } from "./similarity";
import { languagesOf } from "./languages";

export const BOARD_PAIRS = 8;
const BATCH_SIZE = 3;
export const TIMED_SECONDS = 90;
export const STREAK_BONUS_FROM = 3;

export interface Tile {
  id: string;
  pairId: number;
  word: string;
  // Quale lato della coppia si legge sulla tessera (non la colonna) e la sua lingua.
  side: "source" | "target";
  lang: string;
}

// `flipped`: la colonna sinistra mostra la lingua d'arrivo e la destra quella di partenza.
interface PooledPair {
  pairId: number;
  flipped: boolean;
}

export interface GameState {
  pairs: WordPair[];
  similar: boolean;
  direction: Direction;
  pool: PooledPair[];
  sourceSlots: (Tile | null)[];
  targetSlots: (Tile | null)[];
  pendingSourceIndexes: number[];
  pendingTargetIndexes: number[];
  score: number;
  repeat: boolean;
  timed: boolean;
  streak: number;
  mistakes: Map<number, number>;
  matched: Set<number>;
}

export interface MatchResult {
  correct: boolean;
  finished: boolean;
}

export function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

function isFlipped(direction: Direction): boolean {
  return direction === "backward" || (direction === "mixed" && Math.random() < 0.5);
}

function toTile(state: GameState, pair: PooledPair, column: "source" | "target"): Tile {
  const wordPair = state.pairs[pair.pairId]!;
  const side = (column === "source") === pair.flipped ? "target" : "source";
  return {
    id: `${column}-${pair.pairId}`,
    pairId: pair.pairId,
    word: wordPair[side],
    side,
    lang: languagesOf(wordPair.packId)[side],
  };
}

// Toglie dal pool `count` coppie tra le più simili alle `anchors` (le coppie
// già sul tabellone) e le restituisce.
function takeSimilar(
  pool: PooledPair[],
  pairs: WordPair[],
  anchors: WordPair[],
  count: number,
): PooledPair[] {
  const indexes = pickSimilarIndexes(
    pool.map((entry) => pairs[entry.pairId]!),
    anchors,
    count,
  );
  const picked = indexes.map((index) => pool[index]!);
  for (const index of [...indexes].sort((a, b) => b - a)) {
    pool.splice(index, 1);
  }
  return picked;
}

export function createGame(pairs: WordPair[], options: GameOptions): GameState {
  const { direction, repeat, timed, similar } = options;
  const pool = shuffle(pairs.map((_, index) => ({ pairId: index, flipped: isFlipped(direction) })));
  const initialCount = Math.min(BOARD_PAIRS, pool.length);
  const drawn = similar ? takeSimilar(pool, pairs, [], initialCount) : pool.splice(0, initialCount);

  const state: GameState = {
    pairs,
    similar,
    direction,
    pool,
    sourceSlots: [],
    targetSlots: [],
    pendingSourceIndexes: [],
    pendingTargetIndexes: [],
    score: 0,
    // A tempo il pool non deve esaurirsi: la partita finisce solo col timer.
    repeat: repeat || timed,
    timed,
    streak: 0,
    mistakes: new Map(),
    matched: new Set(),
  };
  state.sourceSlots = shuffle(drawn.map((pair) => toTile(state, pair, "source")));
  state.targetSlots = shuffle(drawn.map((pair) => toTile(state, pair, "target")));
  return state;
}

function isBoardEmpty(state: GameState): boolean {
  return (
    state.sourceSlots.every((slot) => slot === null) &&
    state.targetSlots.every((slot) => slot === null)
  );
}

export function peekMatch(state: GameState, sourceTileId: string, targetTileId: string): boolean {
  const sourceTile = state.sourceSlots.find((slot) => slot?.id === sourceTileId) ?? null;
  const targetTile = state.targetSlots.find((slot) => slot?.id === targetTileId) ?? null;
  if (!sourceTile || !targetTile) {
    return false;
  }
  return sourceTile.pairId === targetTile.pairId;
}

function boardPairs(state: GameState): WordPair[] {
  return state.sourceSlots.flatMap((slot) => (slot ? [state.pairs[slot.pairId]!] : []));
}

function flushBatchIfReady(state: GameState): void {
  if (state.pool.length === 0 || state.pendingSourceIndexes.length === 0) {
    return;
  }

  // Sotto la soglia del lotto si aspetta ancora, a meno che il tabellone sia
  // completamente vuoto: in tal caso bisogna rabboccare comunque (altrimenti,
  // con poche coppie totali, non si raggiungerebbe mai la soglia e il
  // tabellone resterebbe vuoto per sempre).
  if (state.pendingSourceIndexes.length < BATCH_SIZE && !isBoardEmpty(state)) {
    return;
  }

  const count = Math.min(BATCH_SIZE, state.pool.length, state.pendingSourceIndexes.length);
  // Il rabbocco pesca parole simili a quelle rimaste sul tabellone.
  const drawn = state.similar
    ? takeSimilar(state.pool, state.pairs, boardPairs(state), count)
    : state.pool.splice(0, count);
  const sourceSlotIndexes = shuffle(state.pendingSourceIndexes.splice(0, count));
  const targetSlotIndexes = shuffle(state.pendingTargetIndexes.splice(0, count));
  const sourceAssignment = shuffle(drawn);
  const targetAssignment = shuffle(drawn);

  sourceSlotIndexes.forEach((slotIndex, i) => {
    state.sourceSlots[slotIndex] = toTile(state, sourceAssignment[i]!, "source");
  });
  targetSlotIndexes.forEach((slotIndex, i) => {
    state.targetSlots[slotIndex] = toTile(state, targetAssignment[i]!, "target");
  });
}

export function attemptMatch(
  state: GameState,
  sourceTileId: string,
  targetTileId: string,
): MatchResult {
  const sourceIndex = state.sourceSlots.findIndex((slot) => slot?.id === sourceTileId);
  const targetIndex = state.targetSlots.findIndex((slot) => slot?.id === targetTileId);
  const sourceTile = sourceIndex >= 0 ? state.sourceSlots[sourceIndex] : null;
  const targetTile = targetIndex >= 0 ? state.targetSlots[targetIndex] : null;

  if (!sourceTile || !targetTile) {
    return { correct: false, finished: false };
  }

  const correct = sourceTile.pairId === targetTile.pairId;

  if (correct) {
    // Punteggio e serie si aggiornano subito; le tessere restano sul tabellone finché
    // non si chiama `clearMatch`, così la coppia si può guardare qualche secondo.
    state.matched.add(sourceTile.pairId);
    state.streak += 1;
    state.score += state.timed && state.streak >= STREAK_BONUS_FROM ? 2 : 1;
  } else {
    state.score -= 1;
    state.streak = 0;
    // Le due coppie sono state confuse tra loro: entrambe vanno ripassate.
    for (const pairId of [sourceTile.pairId, targetTile.pairId]) {
      state.mistakes.set(pairId, (state.mistakes.get(pairId) ?? 0) + 1);
    }
  }

  return { correct, finished: false };
}

// Toglie dal tabellone una coppia già abbinata (`attemptMatch` giusto) e rabbocca.
export function clearMatch(
  state: GameState,
  sourceTileId: string,
  targetTileId: string,
): MatchResult {
  const sourceIndex = state.sourceSlots.findIndex((slot) => slot?.id === sourceTileId);
  const targetIndex = state.targetSlots.findIndex((slot) => slot?.id === targetTileId);
  const sourceTile = sourceIndex >= 0 ? state.sourceSlots[sourceIndex] : null;
  const targetTile = targetIndex >= 0 ? state.targetSlots[targetIndex] : null;

  if (!sourceTile || !targetTile || sourceTile.pairId !== targetTile.pairId) {
    return { correct: false, finished: false };
  }

  if (state.repeat) {
    state.pool.push({ pairId: sourceTile.pairId, flipped: isFlipped(state.direction) });
  }
  state.sourceSlots[sourceIndex] = null;
  state.targetSlots[targetIndex] = null;
  state.pendingSourceIndexes.push(sourceIndex);
  state.pendingTargetIndexes.push(targetIndex);
  flushBatchIfReady(state);

  return { correct: true, finished: state.pool.length === 0 && isBoardEmpty(state) };
}

// Stato minimo per ricavare il risultato: lo condividono abbinamento e quiz.
export interface TrackedState {
  pairs: WordPair[];
  mistakes: Map<number, number>;
  matched: Set<number>;
}

export function getMatched(state: TrackedState): WordPair[] {
  return [...state.matched].map((pairId) => state.pairs[pairId]!);
}

export function getMistakes(state: TrackedState): MistakeEntry[] {
  return [...state.mistakes.entries()]
    .map(([pairId, count]) => ({ pair: state.pairs[pairId]!, count }))
    .sort((a, b) => b.count - a.count);
}
