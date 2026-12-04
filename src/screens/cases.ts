import type { GameResult, WordPair } from "../game/types";
import { CASE_NAMES, caseChoices } from "../game/cases";
import { answerQuiz, buildQuizResult, createQuiz, currentPair, type QuizState } from "../game/quiz";
import { maskSentence } from "../game/sentences";
import { isSpeechAvailable, speakTarget, stopSpeech } from "../game/speech";
import { t } from "../i18n";
import { icon, setIconLabel } from "./icons";
import {
  feedbackMarkup,
  quizHeader,
  renderQuizProgress,
  renderSolvedSentence,
  setFeedback,
} from "./quiz-ui";

export interface CasesScreenOptions {
  onFinish: (result: GameResult) => void;
  onExit: () => void;
}

// Casi: si vede la frase con la lacuna su un articolo o un pronome e si sceglie
// la forma giusta per il caso.
export function renderCasesGame(
  root: HTMLElement,
  pairs: WordPair[],
  options: CasesScreenOptions,
): void {
  const { onFinish, onExit } = options;
  const state: QuizState = createQuiz(pairs);
  let answered = false;
  let answeredPair: WordPair | null = null;
  let finished = false;
  let ended = false;

  root.innerHTML = `
    <div class="game quiz">
      ${quizHeader()}
      <div class="quiz__card quiz__card--sentence">
        <p class="quiz__prompt">${t("cases.prompt")}</p>
        <p class="quiz__word quiz__word--sentence"></p>
        <p class="quiz__translation"></p>
        <p class="quiz__case" hidden></p>
        ${
          isSpeechAvailable()
            ? `<div class="quiz__tools" hidden><button type="button" class="pill-button" data-tool="speak">${icon("volume-2", 18)}<span>${t("quiz.listen")}</span></button></div>`
            : ""
        }
      </div>
      <div class="quiz__dock">
        <div class="quiz__cases"></div>
        ${feedbackMarkup(`<button type="button" class="button button--primary quiz__next" hidden></button>`)}
      </div>
    </div>
  `;

  const gameEl = root.querySelector<HTMLElement>(".game");
  const exitButton = root.querySelector<HTMLButtonElement>(".game__exit-button");
  const wordEl = root.querySelector<HTMLElement>(".quiz__word");
  const translationEl = root.querySelector<HTMLElement>(".quiz__translation");
  const feedbackEl = root.querySelector<HTMLElement>(".feedback");
  const caseEl = root.querySelector<HTMLElement>(".quiz__case");
  const toolsEl = root.querySelector<HTMLElement>(".quiz__tools");
  const speakButton = root.querySelector<HTMLButtonElement>('[data-tool="speak"]');
  const choicesEl = root.querySelector<HTMLElement>(".quiz__cases");
  const nextButton = root.querySelector<HTMLButtonElement>(".quiz__next");
  if (
    !gameEl ||
    !exitButton ||
    !wordEl ||
    !translationEl ||
    !feedbackEl ||
    !caseEl ||
    !choicesEl ||
    !nextButton
  ) {
    throw new Error("Struttura DOM del gioco non valida");
  }

  function choiceButtons(): HTMLButtonElement[] {
    return [...choicesEl!.querySelectorAll<HTMLButtonElement>("[data-form]")];
  }

  function renderCard(): void {
    const pair = currentPair(state);
    if (!pair || !pair.blank) {
      return;
    }
    answered = false;
    renderQuizProgress(root, state);
    wordEl!.textContent = maskSentence(pair.target, pair.blank) ?? pair.target;
    translationEl!.textContent = pair.source;
    setFeedback(feedbackEl!, null);
    caseEl!.hidden = true;
    nextButton!.hidden = true;
    if (toolsEl) {
      toolsEl.hidden = true;
    }
    choicesEl!.replaceChildren(
      ...caseChoices(pair.blank).map((form) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "choice-button case-button";
        button.dataset.form = form;
        button.textContent = form;
        return button;
      }),
    );
  }

  function advance(): void {
    if (ended) {
      return;
    }
    if (finished) {
      ended = true;
      onFinish(buildQuizResult(state));
      return;
    }
    renderCard();
  }

  function answer(form: string): void {
    const pair = currentPair(state);
    if (answered || ended || !pair || !pair.blank || !pair.grammarCase) {
      return;
    }
    answered = true;
    answeredPair = pair;

    const correct = form.toLowerCase() === pair.blank.toLowerCase();
    finished = answerQuiz(state, correct ? "correct" : "wrong");
    renderQuizProgress(root, state);
    speakTarget(pair);

    for (const button of choiceButtons()) {
      button.disabled = true;
      if (button.dataset.form?.toLowerCase() === pair.blank.toLowerCase()) {
        button.classList.add("choice-button--right");
      } else if (button.dataset.form === form) {
        button.classList.add("choice-button--wrong");
      }
    }
    renderSolvedSentence(wordEl!, pair.target, pair.blank, correct ? "correct" : "wrong");
    setFeedback(feedbackEl!, correct ? "correct" : "wrong", {
      text: correct ? "" : t("quiz.rightAnswer"),
      strong: correct ? undefined : pair.blank,
    });
    const caseName = document.createElement("span");
    caseName.className = "chip-label";
    caseName.textContent = CASE_NAMES[pair.grammarCase];
    caseEl!.replaceChildren(caseName, pair.caseHint ?? "");
    caseEl!.hidden = false;
    if (toolsEl) {
      toolsEl.hidden = false;
    }
    setIconLabel(nextButton!, "arrow-right", t(finished ? "quiz.finish" : "quiz.next"), {
      trailing: true,
    });

    // Si avanza sempre a tap: serve il tempo di leggere il caso e di riascoltare
    // la frase (dopo la risposta `currentPair` è già la carta successiva).
    nextButton!.hidden = false;
  }

  exitButton.addEventListener("click", () => {
    ended = true;
    stopSpeech();
    onExit();
  });
  nextButton.addEventListener("click", advance);
  speakButton?.addEventListener("click", () => {
    if (answeredPair && answered) {
      speakTarget(answeredPair, { interrupt: true });
    }
  });
  // Il listener sta sull'elemento di questo render, non su `root`.
  choicesEl.addEventListener("click", (event) => {
    const form = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-form]")?.dataset
      .form;
    if (form) {
      answer(form);
    }
  });

  renderCard();
}
