import type { GameOptions, GameResult, WordPair } from "../game/types";
import {
  attemptMatch,
  clearMatch,
  createGame,
  getMatched,
  getMistakes,
  peekMatch,
  STREAK_BONUS_FROM,
  TIMED_SECONDS,
  type GameState,
  type Tile,
} from "../game/engine";
import { speak } from "../game/speech";
import { t, tn } from "../i18n";
import { icon } from "./icons";

type Side = "source" | "target";

interface Selection {
  side: Side;
  tileId: string;
}

// Abbinamento sbagliato: le due tessere lampeggiano in rosso.
interface Flash {
  sourceId: string;
  targetId: string;
}

// Una coppia giusta resta verde per questo tempo, per memorizzarla, e il tedesco si legge due volte.
const MATCH_HOLD_MS = 2500;
const REPEAT_PAUSE_MS = 400;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface GameScreenOptions {
  game: GameOptions;
  onFinish: (result: GameResult) => void;
  onExit: () => void;
}

export function renderGame(root: HTMLElement, pairs: WordPair[], options: GameScreenOptions): void {
  const { game, onFinish, onExit } = options;
  const state: GameState = createGame(pairs, game);
  let selection: Selection | null = null;
  let busy = false;
  let flash: Flash | null = null;
  // Tessere di coppie giuste ancora in vista: restano verdi e non si toccano.
  const held = new Set<string>();
  // Ogni coppia giusta lo incrementa: la seconda lettura di una coppia vecchia salta.
  let speechTicket = 0;

  root.innerHTML = `
    <div class="game">
      <header class="app-bar">
        <button type="button" class="icon-button game__exit-button" aria-label="${t("quiz.exit")}">${icon("x", 24)}</button>
        <span class="chip"><span class="game__score"></span><span class="game__score-unit"></span></span>
        <span class="chip chip--streak game__streak" hidden></span>
        <span class="app-bar__spacer"></span>
        <span class="chip game__timer" hidden></span>
      </header>
      <div class="progress game__time-left" aria-hidden="true" hidden><span class="progress__fill"></span></div>
      <div class="game__board">
        <div class="game__column game__column--source"></div>
        <div class="game__column game__column--target"></div>
      </div>
      <p class="game__hint">${t("game.hint")}</p>
    </div>
  `;

  const gameEl = root.querySelector<HTMLElement>(".game");
  if (!gameEl) {
    throw new Error("Struttura DOM del gioco non valida");
  }

  const scoreElRef = root.querySelector<HTMLElement>(".game__score");
  const sourceColumnRef = root.querySelector<HTMLElement>(".game__column--source");
  const targetColumnRef = root.querySelector<HTMLElement>(".game__column--target");
  const exitButtonRef = root.querySelector<HTMLButtonElement>(".game__exit-button");

  const timerElRef = root.querySelector<HTMLElement>(".game__timer");
  const streakElRef = root.querySelector<HTMLElement>(".game__streak");

  if (
    !scoreElRef ||
    !sourceColumnRef ||
    !targetColumnRef ||
    !exitButtonRef ||
    !timerElRef ||
    !streakElRef
  ) {
    throw new Error("Struttura DOM del gioco non valida");
  }

  // Dopo la fine (o l'uscita) i timeout e i click ancora in volo vanno ignorati.
  let ended = false;
  let timerId: number | undefined;

  function buildResult(reason: GameResult["reason"]): GameResult {
    return {
      reason,
      score: state.score,
      mistakes: getMistakes(state),
      matched: getMatched(state),
    };
  }

  function end(): void {
    ended = true;
    window.clearInterval(timerId);
  }

  exitButtonRef.addEventListener("click", () => {
    end();
    onExit();
  });

  const timerEl = timerElRef;
  const streakEl = streakElRef;
  const scoreEl = scoreElRef;
  const scoreUnitEl = root.querySelector<HTMLElement>(".game__score-unit")!;
  const sourceColumn = sourceColumnRef;
  const targetColumn = targetColumnRef;

  function renderColumn(container: HTMLElement, slots: (Tile | null)[], side: Side): void {
    container.innerHTML = "";
    for (const tile of slots) {
      const cell = document.createElement("div");
      cell.className = "tile-slot";

      if (tile) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "tile";
        button.textContent = tile.word;
        button.dataset.tileId = tile.id;
        button.dataset.side = side;

        if (selection?.tileId === tile.id) {
          button.classList.add("tile--selected");
        }
        if (held.has(tile.id)) {
          button.classList.add("tile--correct");
          button.disabled = true;
        }
        if (flash && (flash.sourceId === tile.id || flash.targetId === tile.id)) {
          button.classList.add("tile--wrong");
        }

        cell.appendChild(button);
      }

      container.appendChild(cell);
    }
  }

  function render(): void {
    scoreEl.textContent = String(state.score);
    scoreUnitEl.textContent = tn("game.points", Math.abs(state.score));
    const streak = state.timed && state.streak >= STREAK_BONUS_FROM;
    streakEl.hidden = !streak;
    streakEl.innerHTML = streak ? `${icon("flame", 16)}${state.streak}` : "";
    streakEl.setAttribute("aria-label", streak ? t("game.streak", { count: state.streak }) : "");
    renderColumn(sourceColumn, state.sourceSlots, "source");
    renderColumn(targetColumn, state.targetSlots, "target");
  }

  function handleTileClick(side: Side, tileId: string): void {
    if (busy || ended || held.has(tileId)) {
      return;
    }

    if (!selection || selection.side === side) {
      selection = { side, tileId };
      render();
      return;
    }

    const sourceId = side === "source" ? tileId : selection.tileId;
    const targetId = side === "target" ? tileId : selection.tileId;
    selection = null;

    if (peekMatch(state, sourceId, targetId)) {
      holdMatch(sourceId, targetId);
      return;
    }

    busy = true;
    flash = { sourceId, targetId };
    render();

    window.setTimeout(() => {
      if (ended) {
        return;
      }
      attemptMatch(state, sourceId, targetId);
      flash = null;
      busy = false;
      render();
    }, 350);
  }

  // Coppia giusta: punteggio subito, tessere in vista per `MATCH_HOLD_MS` mentre il resto
  // del tabellone resta giocabile, poi si tolgono.
  function holdMatch(sourceId: string, targetId: string): void {
    const targetTile = [...state.sourceSlots, ...state.targetSlots].find(
      (slot) => (slot?.id === sourceId || slot?.id === targetId) && slot.side === "target",
    );
    if (targetTile) {
      void speakTwice(targetTile.word, targetTile.lang);
    }

    attemptMatch(state, sourceId, targetId);
    held.add(sourceId);
    held.add(targetId);
    render();

    window.setTimeout(() => {
      if (ended) {
        return;
      }
      const result = clearMatch(state, sourceId, targetId);
      held.delete(sourceId);
      held.delete(targetId);

      if (result.finished) {
        end();
        onFinish(buildResult("completed"));
        return;
      }

      render();
    }, MATCH_HOLD_MS);
  }

  async function speakTwice(word: string, lang: string): Promise<void> {
    const mine = ++speechTicket;
    await speak(word, lang, { untilEnd: true });
    await sleep(REPEAT_PAUSE_MS);
    if (mine === speechTicket && !ended) {
      await speak(word, lang);
    }
  }

  if (state.timed) {
    let remaining = TIMED_SECONDS;
    const timeLeft = root.querySelector<HTMLElement>(".game__time-left");
    const timeFill = timeLeft?.querySelector<HTMLElement>(".progress__fill");
    const renderTimer = (): void => {
      const minutes = Math.floor(remaining / 60);
      const seconds = String(remaining % 60).padStart(2, "0");
      timerEl.innerHTML = `${icon("timer", 16)}${minutes}:${seconds}`;
      timerEl.setAttribute("aria-label", tn("game.secondsLeft", remaining));
      if (timeFill) {
        timeFill.style.width = `${(remaining / TIMED_SECONDS) * 100}%`;
      }
    };
    timerEl.hidden = false;
    if (timeLeft) {
      timeLeft.hidden = false;
    }
    renderTimer();
    timerId = window.setInterval(() => {
      remaining -= 1;
      renderTimer();
      if (remaining <= 0) {
        end();
        onFinish(buildResult("timeout"));
      }
    }, 1000);
  }

  // Il listener sta sull'elemento creato da questo render: su `root` (#app,
  // sempre lo stesso) si accumulerebbe a ogni partita.
  gameEl.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    const button = target.closest<HTMLButtonElement>("button[data-tile-id]");
    const tileId = button?.dataset.tileId;
    const side = button?.dataset.side as Side | undefined;
    if (!tileId || !side) {
      return;
    }
    handleTileClick(side, tileId);
  });

  render();
}
