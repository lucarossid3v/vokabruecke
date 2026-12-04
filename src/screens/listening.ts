import type { GameResult, WordPair } from "../game/types";
import { buildChoices } from "../game/listening";
import { answerQuiz, buildQuizResult, createQuiz, currentPair, type QuizState } from "../game/quiz";
import { speakTarget, stopSpeech } from "../game/speech";
import { t } from "../i18n";
import { icon, setIconLabel } from "./icons";
import { feedbackMarkup, quizHeader, renderQuizProgress, setFeedback } from "./quiz-ui";

const SLOW_RATE = 0.5;

export interface ListeningScreenOptions {
  // Coppie da cui pescare i distrattori (default: le coppie giocate).
  pool?: WordPair[];
  // Distrattori simili alla risposta giusta invece che casuali.
  similar?: boolean;
  onFinish: (result: GameResult) => void;
  onExit: () => void;
}

// Ascolto: si sente la parola tedesca e si sceglie la traduzione italiana.
// L'avanzamento è sempre a tap: su iOS la voce parte solo da un gesto
// dell'utente, quindi l'audio della carta successiva parte dal tap su "Avanti".
export function renderListeningGame(
  root: HTMLElement,
  pairs: WordPair[],
  options: ListeningScreenOptions,
): void {
  const { onFinish, onExit, pool = pairs, similar = false } = options;
  const state: QuizState = createQuiz(pairs);
  let choices: WordPair[] = [];
  let answered = false;
  let finished = false;
  let ended = false;

  root.innerHTML = `
    <div class="game quiz">
      ${quizHeader()}
      <div class="quiz__card">
        <p class="quiz__prompt">${t("listening.prompt")}</p>
        <div class="listen__buttons">
          <span class="listen__play-item">
            <button type="button" class="icon-button icon-button--tonal" data-rate="1" aria-label="${t("quiz.listen")}">${icon("volume-2", 28)}</button>
            <span aria-hidden="true">${t("listening.normal")}</span>
          </span>
          <span class="listen__play-item">
            <button type="button" class="icon-button icon-button--tonal" data-rate="${SLOW_RATE}" aria-label="${t("listening.slowAria")}">${icon("snail", 28)}</button>
            <span aria-hidden="true">${t("listening.slow")}</span>
          </span>
        </div>
        <p class="quiz__word" hidden></p>
      </div>
      <div class="quiz__dock">
        <div class="listen__choices"></div>
        ${feedbackMarkup(`<button type="button" class="button button--primary quiz__next" hidden></button>`)}
      </div>
    </div>
  `;

  const gameEl = root.querySelector<HTMLElement>(".game");
  const exitButton = root.querySelector<HTMLButtonElement>(".game__exit-button");
  const wordEl = root.querySelector<HTMLElement>(".quiz__word");
  const feedbackEl = root.querySelector<HTMLElement>(".feedback");
  const choicesEl = root.querySelector<HTMLElement>(".listen__choices");
  const nextButton = root.querySelector<HTMLButtonElement>(".quiz__next");
  if (!gameEl || !exitButton || !wordEl || !feedbackEl || !choicesEl || !nextButton) {
    throw new Error("Struttura DOM del gioco non valida");
  }

  function renderProgress(): void {
    renderQuizProgress(root, state);
  }

  function play(rate: number): void {
    const pair = currentPair(state);
    if (pair) {
      speakTarget(pair, { rate, interrupt: true });
    }
  }

  function renderCard(): void {
    const pair = currentPair(state);
    if (!pair) {
      return;
    }
    answered = false;
    choices = buildChoices(pool, pair, undefined, similar);
    renderProgress();
    wordEl!.hidden = true;
    wordEl!.textContent = "";
    setFeedback(feedbackEl!, null);
    nextButton!.hidden = true;

    choicesEl!.replaceChildren(
      ...choices.map((choice, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "choice-button listen__choice";
        button.dataset.index = String(index);
        button.textContent = choice.source;
        return button;
      }),
    );
    play(1);
  }

  function answer(index: number): void {
    const pair = currentPair(state);
    const picked = choices[index];
    if (answered || ended || !pair || !picked) {
      return;
    }
    answered = true;

    const correct = picked === pair;
    finished = answerQuiz(state, correct ? "correct" : "wrong");
    renderProgress();

    choicesEl!.querySelectorAll<HTMLButtonElement>(".listen__choice").forEach((button, i) => {
      button.disabled = true;
      if (choices[i] === pair) {
        button.classList.add("choice-button--right");
        button.insertAdjacentHTML("beforeend", icon("check"));
      } else if (i === index) {
        button.classList.add("choice-button--wrong");
        button.insertAdjacentHTML("beforeend", icon("x"));
      }
    });
    wordEl!.textContent = pair.target;
    wordEl!.hidden = false;
    setFeedback(feedbackEl!, correct ? "correct" : "wrong", {
      text: correct ? "" : t("listening.was"),
      strong: correct ? undefined : pair.source,
    });
    setIconLabel(nextButton!, "arrow-right", t(finished ? "quiz.finish" : "quiz.next"), {
      trailing: true,
    });
    nextButton!.hidden = false;
  }

  function leave(): void {
    ended = true;
    stopSpeech();
  }

  exitButton.addEventListener("click", () => {
    leave();
    onExit();
  });

  nextButton.addEventListener("click", () => {
    if (ended) {
      return;
    }
    if (finished) {
      leave();
      onFinish(buildQuizResult(state));
      return;
    }
    renderCard();
  });

  // Il listener sta sull'elemento di questo render, non su `root`.
  gameEl.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const playButton = target.closest<HTMLElement>("[data-rate]");
    if (playButton) {
      play(Number(playButton.dataset.rate));
      return;
    }
    const choiceButton = target.closest<HTMLElement>("[data-index]");
    if (choiceButton) {
      answer(Number(choiceButton.dataset.index));
    }
  });

  renderCard();
}
