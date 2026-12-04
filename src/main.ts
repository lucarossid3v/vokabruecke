import "./style.css";
import type { GameMode, GameOptions, GameResult, CollectionMeta, WordPair } from "./game/types";
import { loadCollection, quickGamePairs } from "./game/catalog";
import { reloadContent } from "./game/content";
import { inActiveCourse } from "./game/course";
import { supportsMode } from "./game/nouns";
import { getDuePairs, recordResult } from "./game/progress";
import { applyTheme } from "./game/theme";
import { applyLocale, t } from "./i18n";
import { renderMenu } from "./screens/menu";
import { renderArticlesGame } from "./screens/articles";
import { renderCasesGame } from "./screens/cases";
import { renderListeningGame } from "./screens/listening";
import { renderSpeakingGame } from "./screens/speaking";
import { renderGame } from "./screens/game";
import { renderTypingGame } from "./screens/typing";
import { renderVictory } from "./screens/victory";

const appRoot = document.querySelector<HTMLDivElement>("#app");
if (!appRoot) {
  throw new Error("Elemento #app non trovato");
}
const app = appRoot;

// Senza `mode` si apre la home; con `mode` la schermata di quella modalità.
function showMenu(notice?: string, mode?: GameMode): void {
  renderMenu(app, startCollection, startReview, startQuickGame, { notice, mode });
}

// Quick game: 25 coppie a caso da tutte le raccolte di parole, ricalcolate a ogni partita.
function startQuickGame(game: GameOptions): void {
  startGame(quickGamePairs(), { ...game, last: undefined });
}

function startCollection(collection: CollectionMeta, game: GameOptions): void {
  const pairs = loadCollection(collection.id);
  startGame(game.last ? pairs.slice(-game.last) : pairs, game);
}

// Ripasso del giorno: le coppie in scadenza da tutte le raccolte giocate del corso
// attivo, che la modalità scelta sa giocare.
function startReview(game: GameOptions): void {
  const pairs = getDuePairs(
    undefined,
    undefined,
    (pair) => inActiveCourse(pair.packId) && supportsMode(game.mode, pair),
  );
  if (pairs.length > 0) {
    startGame(pairs, game);
  }
}

// `track`: la partita aggiorna i progressi salvati. Il ripasso degli errori
// subito dopo una partita non lo fa, per non contare due volte le stesse coppie.
// `pool`: da dove l'ascolto pesca i distrattori. Nel ripasso degli errori sono
// tutte le coppie della partita, non solo quelle sbagliate.
function startGame(
  allPairs: WordPair[],
  game: GameOptions,
  track = true,
  pool: WordPair[] = allPairs,
): void {
  const pairs = allPairs.filter((pair) => supportsMode(game.mode, pair));
  if (pairs.length === 0) {
    showMenu(t("app.noSuitablePairs"), game.mode);
    return;
  }
  if (game.mode === "listening" && pool.length < 2) {
    showMenu(t("app.listeningNeedsTwo"), game.mode);
    return;
  }

  const onFinish = (result: GameResult): void => {
    if (track) {
      // Il parlato fa solo salire le coppie: il riconoscitore a volte sbaglia.
      recordResult(result, undefined, { demote: game.mode !== "speaking" });
    }
    renderVictory(
      app,
      result,
      // Il ripasso gioca solo le coppie sbagliate, nella stessa modalità.
      () =>
        startGame(
          result.mistakes.map((mistake) => mistake.pair),
          {
            mode: game.mode,
            direction: game.direction,
            repeat: false,
            timed: false,
            similar: game.similar,
          },
          false,
          pool,
        ),
      () => showMenu(undefined, game.mode),
    );
  };
  const onExit = (): void => showMenu(undefined, game.mode);

  if (game.mode === "articles") {
    renderArticlesGame(app, pairs, { onFinish, onExit });
  } else if (game.mode === "cases") {
    renderCasesGame(app, pairs, { onFinish, onExit });
  } else if (game.mode === "typing") {
    renderTypingGame(app, pairs, { onFinish, onExit });
  } else if (game.mode === "plurals") {
    renderTypingGame(app, pairs, { plural: true, onFinish, onExit });
  } else if (game.mode === "cloze") {
    renderTypingGame(app, pairs, { cloze: true, onFinish, onExit });
  } else if (game.mode === "speaking") {
    renderSpeakingGame(app, pairs, { onFinish, onExit });
  } else if (game.mode === "listening") {
    renderListeningGame(app, pairs, { pool, similar: game.similar, onFinish, onExit });
  } else {
    renderGame(app, pairs, { game, onFinish, onExit });
  }
}

// I contenuti si caricano una volta, prima del menu: da lì in poi le schermate li leggono
// in modo sincrono.
async function start(): Promise<void> {
  app.textContent = t("common.loading");
  try {
    const errors = await reloadContent();
    showMenu(errors.length > 0 ? t("app.someContentFailed") : undefined);
  } catch (error) {
    console.error(error);
    app.textContent = t("app.loadFailed");
  }
}

applyTheme();
applyLocale();
void start();
