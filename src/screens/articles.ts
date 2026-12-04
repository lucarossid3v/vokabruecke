import type { GameResult, WordPair } from "../game/types";
import { parseNoun } from "../game/nouns";
import { answerQuiz, buildQuizResult, createQuiz, currentPair, type QuizState } from "../game/quiz";
import { speakTarget } from "../game/speech";
import { t } from "../i18n";
import { icon, setIconLabel } from "./icons";
import { feedbackMarkup, quizHeader, renderQuizProgress, setFeedback } from "./quiz-ui";

const ARTICLES: string[] = ["der", "die", "das"];
const NEXT_DELAY_MS = 700;

export interface ArticlesScreenOptions {
  onFinish: (result: GameResult) => void;
  onExit: () => void;
}

// Der/Die/Das: si vede il sostantivo senza articolo e si sceglie il genere.
export function renderArticlesGame(
  root: HTMLElement,
  pairs: WordPair[],
  options: ArticlesScreenOptions,
): void {
  const { onFinish, onExit } = options;
  const state: QuizState = createQuiz(pairs);
  let answered = false;
  let ended = false;
  let nextTimer: number | undefined;

  root.innerHTML = `
    <div class="game quiz">
      ${quizHeader()}
      <div class="quiz__card">
        <p class="quiz__prompt">${t("articles.prompt")}</p>
        <p class="quiz__word"></p>
        <p class="quiz__translation"></p>
      </div>
      <div class="quiz__dock">
        <div class="quiz__articles">
          ${ARTICLES.map(
            (article) =>
              `<button type="button" class="article-button article-button--${article}" data-article="${article}">${article}</button>`,
          ).join("")}
        </div>
        ${feedbackMarkup(`<button type="button" class="button button--primary quiz__next" hidden></button>`)}
      </div>
    </div>
  `;

  const gameEl = root.querySelector<HTMLElement>(".game");
  const exitButton = root.querySelector<HTMLButtonElement>(".game__exit-button");
  const wordEl = root.querySelector<HTMLElement>(".quiz__word");
  const translationEl = root.querySelector<HTMLElement>(".quiz__translation");
  const feedbackEl = root.querySelector<HTMLElement>(".feedback");
  const nextButton = root.querySelector<HTMLButtonElement>(".quiz__next");
  const articleButtons = [...root.querySelectorAll<HTMLButtonElement>(".article-button")];
  if (!gameEl || !exitButton || !wordEl || !translationEl || !feedbackEl || !nextButton) {
    throw new Error("Struttura DOM del gioco non valida");
  }

  function renderCard(): void {
    const pair = currentPair(state);
    const noun = pair ? parseNoun(pair) : null;
    if (!pair || !noun) {
      return;
    }
    answered = false;
    renderQuizProgress(root, state);
    wordEl!.textContent = noun.noun;
    translationEl!.textContent = pair.source;
    setFeedback(feedbackEl!, null);
    nextButton!.hidden = true;
    for (const button of articleButtons) {
      button.disabled = false;
      button.classList.remove("article-button--right", "article-button--wrong");
      button.textContent = button.dataset.article ?? "";
    }
  }

  function advance(): void {
    window.clearTimeout(nextTimer);
    if (ended) {
      return;
    }
    renderCard();
  }

  function answer(article: string): void {
    const pair = currentPair(state);
    const noun = pair ? parseNoun(pair) : null;
    if (answered || ended || !pair || !noun) {
      return;
    }
    answered = true;

    const correct = article === noun.article;
    const finished = answerQuiz(state, correct ? "correct" : "wrong");
    renderQuizProgress(root, state);
    speakTarget(pair);

    for (const button of articleButtons) {
      button.disabled = true;
      if (button.dataset.article === noun.article) {
        button.classList.add("article-button--right");
        button.insertAdjacentHTML("beforeend", icon("check", 22));
      } else if (button.dataset.article === article) {
        button.classList.add("article-button--wrong");
        button.insertAdjacentHTML("beforeend", icon("x", 22));
      }
    }
    setFeedback(feedbackEl!, correct ? "correct" : "wrong", {
      text: correct ? "" : t("articles.itIs"),
      strong: `${noun.article} ${noun.noun}`,
    });

    if (finished) {
      ended = true;
      nextTimer = window.setTimeout(() => onFinish(buildQuizResult(state)), NEXT_DELAY_MS);
    } else if (correct) {
      nextTimer = window.setTimeout(advance, NEXT_DELAY_MS);
    } else {
      // Dopo un errore si aspetta il tap: serve il tempo di leggere l'articolo.
      setIconLabel(nextButton!, "arrow-right", t("quiz.next"), { trailing: true });
      nextButton!.hidden = false;
    }
  }

  exitButton.addEventListener("click", () => {
    ended = true;
    window.clearTimeout(nextTimer);
    onExit();
  });
  nextButton.addEventListener("click", advance);
  // Il listener sta sull'elemento di questo render, non su `root`.
  gameEl.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-article]");
    const article = button?.dataset.article as string | undefined;
    if (article) {
      answer(article);
    }
  });

  renderCard();
}
