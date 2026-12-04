import type { GameResult, WordPair } from "../game/types";
import { checkCloze, checkPlural, checkTyped } from "../game/answers";
import { articleHint, articleOf, stripPluralMarker } from "../game/nouns";
import { glossFor } from "../game/catalog";
import { languagesOf } from "../game/languages";
import { languageName, profileFor } from "../game/profiles";
import { t } from "../i18n";
import { maskSentence } from "../game/sentences";
import {
  answerQuiz,
  buildQuizResult,
  createQuiz,
  currentPair,
  type QuizOutcome,
  type QuizState,
} from "../game/quiz";
import { copyText } from "../game/clipboard";
import { isSpeechAvailable, speakTarget, stopSpeech } from "../game/speech";
import { icon, setIconLabel } from "./icons";
import {
  feedbackMarkup,
  quizHeader,
  renderQuizProgress,
  renderSolvedSentence,
  setFeedback,
} from "./quiz-ui";

const NEXT_DELAY_MS = 700;

export interface TypingScreenOptions {
  // Plurali: si vede il singolare tedesco e si scrive il plurale.
  plural?: boolean;
  // Frasi: si vede la frase tedesca con una lacuna e si scrive la parola mancante.
  cloze?: boolean;
  onFinish: (result: GameResult) => void;
  onExit: () => void;
}

// Digitazione: si vede la parola italiana e si scrive quella tedesca. Nella
// variante `plural` si vede il singolare tedesco e si scrive il plurale; nella
// variante `cloze` si vede la frase tedesca con una lacuna.
export function renderTypingGame(
  root: HTMLElement,
  pairs: WordPair[],
  options: TypingScreenOptions,
): void {
  const { onFinish, onExit, plural = false, cloze = false } = options;
  const state: QuizState = createQuiz(pairs);
  let phase: "asking" | "feedback" = "asking";
  // La coppia appena risposta: `answerQuiz` sposta già lo stato sulla successiva.
  let answeredPair: WordPair | null = null;
  let finished = false;
  let ended = false;
  let nextTimer: number | undefined;

  const target = languagesOf(pairs[0]?.packId).target;
  const language = languageName(target);
  const specialChars = profileFor(target).specialChars;
  const prompt = plural
    ? t("typing.pluralPrompt")
    : cloze
      ? t("typing.clozePrompt")
      : t("typing.prompt", { language });
  const inputLabel = plural
    ? t("typing.pluralInput", { language })
    : cloze
      ? t("typing.missingWord")
      : t("typing.translationInput", { language });
  root.innerHTML = `
    <div class="game quiz quiz--typing">
      ${quizHeader()}
      <div class="quiz__card${cloze ? " quiz__card--sentence" : ""}">
        <p class="quiz__prompt">${prompt}</p>
        <p class="quiz__word"></p>
        <p class="quiz__translation"></p>
        <div class="quiz__tools" hidden>
          ${isSpeechAvailable() ? `<button type="button" class="pill-button" data-tool="speak">${icon("volume-2", 18)}<span>${t("quiz.listen")}</span></button>` : ""}
          ${cloze ? `<button type="button" class="pill-button" data-tool="copy"></button>` : ""}
        </div>
        ${cloze ? `<dl class="quiz__gloss" hidden></dl>` : ""}
      </div>
      <form class="quiz__form" autocomplete="off">
        <input
          class="quiz__input"
          type="text"
          lang="${target}"
          autocapitalize="off"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="done"
          aria-label="${inputLabel}"
        />
        <div class="quiz__chars">
          ${specialChars.map((char) => `<button type="button" class="quiz__char" data-char="${char}">${char}</button>`).join("")}
        </div>
        ${feedbackMarkup(`<div class="quiz__actions">
          <button type="button" class="button button--secondary quiz__skip">${t("quiz.dontKnow")}</button>
          <button type="submit" class="button button--primary quiz__submit">${t("typing.check")}</button>
        </div>`)}
      </form>
    </div>
  `;

  const form = root.querySelector<HTMLFormElement>(".quiz__form");
  const exitButton = root.querySelector<HTMLButtonElement>(".game__exit-button");
  const wordEl = root.querySelector<HTMLElement>(".quiz__word");
  const hintEl = root.querySelector<HTMLElement>(".quiz__translation");
  const feedbackEl = root.querySelector<HTMLElement>(".feedback");
  const input = root.querySelector<HTMLInputElement>(".quiz__input");
  const charsEl = root.querySelector<HTMLElement>(".quiz__chars");
  const skipButton = root.querySelector<HTMLButtonElement>(".quiz__skip");
  const submitButton = root.querySelector<HTMLButtonElement>(".quiz__submit");
  const toolsEl = root.querySelector<HTMLElement>(".quiz__tools");
  const glossEl = root.querySelector<HTMLElement>(".quiz__gloss");
  if (
    !form ||
    !exitButton ||
    !wordEl ||
    !hintEl ||
    !feedbackEl ||
    !input ||
    !charsEl ||
    !skipButton ||
    !submitButton
  ) {
    throw new Error("Struttura DOM del gioco non valida");
  }

  // Ascolta e Copia compaiono dopo la risposta: prima svelerebbero la soluzione.
  function setTools(visible: boolean): void {
    if (!toolsEl) {
      return;
    }
    toolsEl.hidden = !visible || toolsEl.querySelector("[data-tool]") === null;
    const copyButton = toolsEl.querySelector<HTMLButtonElement>('[data-tool="copy"]');
    if (copyButton) {
      setIconLabel(copyButton, "copy", t("typing.copy"), { size: 18 });
    }
  }

  // I termini della frase con la traduzione, se il file delle frasi li ha.
  function renderGloss(pair: WordPair | null): void {
    if (!glossEl) {
      return;
    }
    const gloss = pair ? glossFor(pair) : [];
    glossEl.replaceChildren(
      ...gloss.flatMap(({ term, translation }) => {
        const word = document.createElement("dt");
        word.textContent = term;
        const meaning = document.createElement("dd");
        meaning.textContent = translation;
        return [word, meaning];
      }),
    );
    glossEl.hidden = gloss.length === 0;
  }

  function renderProgress(): void {
    renderQuizProgress(root, state);
  }

  function renderCard(): void {
    const pair = currentPair(state);
    if (!pair) {
      return;
    }
    phase = "asking";
    renderProgress();
    if (cloze) {
      wordEl!.textContent = maskSentence(pair.target, pair.blank ?? "") ?? pair.target;
      hintEl!.textContent = pair.source;
    } else if (plural) {
      wordEl!.textContent = pair.singular ?? "";
      hintEl!.textContent = stripPluralMarker(pair);
    } else {
      wordEl!.textContent = pair.source;
      hintEl!.textContent = articleHint(pair, "write");
    }
    // Le frasi sono lunghe: carattere più piccolo, per non andare a capo troppo.
    wordEl!.classList.toggle("quiz__word--sentence", (wordEl!.textContent ?? "").length > 22);
    setFeedback(feedbackEl!, null);
    input!.value = "";
    input!.readOnly = false;
    delete input!.dataset.outcome;
    charsEl!.hidden = false;
    skipButton!.hidden = false;
    submitButton!.textContent = t("typing.check");
    setTools(false);
    renderGloss(null);
    // Il fuoco resta sull'input: così la tastiera virtuale non si chiude.
    input!.focus();
  }

  function advance(): void {
    window.clearTimeout(nextTimer);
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

  function resolve(outcome: QuizOutcome, pair: WordPair): void {
    phase = "feedback";
    answeredPair = pair;
    finished = answerQuiz(state, outcome);
    renderProgress();
    speakTarget(pair);

    const article = articleOf(pair);
    // Nelle frasi la frase risolta è già sulla carta: la soluzione è la parola.
    const solution = cloze ? (pair.blank ?? pair.target) : pair.target;
    if (outcome === "correct") {
      setFeedback(feedbackEl!, outcome, { strong: cloze ? undefined : solution });
    } else if (outcome === "partial" && article) {
      setFeedback(feedbackEl!, outcome, {
        text: t("quiz.articleIs", { article }),
        strong: solution,
      });
    } else {
      setFeedback(feedbackEl!, outcome, { text: t("quiz.rightAnswer"), strong: solution });
    }
    if (cloze && pair.blank) {
      renderSolvedSentence(wordEl!, pair.target, pair.blank, outcome);
    }

    input!.readOnly = true;
    input!.dataset.outcome = outcome;
    charsEl!.hidden = true;
    skipButton!.hidden = true;
    setIconLabel(submitButton!, "arrow-right", t(finished ? "quiz.finish" : "quiz.next"), {
      trailing: true,
    });
    setTools(true);
    renderGloss(pair);

    // Se la risposta è giusta si avanza da soli; altrimenti serve il tap,
    // per avere il tempo di leggere la soluzione. Nelle frasi si avanza sempre
    // a tap, per poter riascoltare o copiare la frase.
    if (outcome === "correct" && !cloze) {
      nextTimer = window.setTimeout(advance, NEXT_DELAY_MS);
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (ended) {
      return;
    }
    if (phase === "feedback") {
      advance();
      return;
    }
    const pair = currentPair(state);
    if (pair && input.value.trim().length > 0) {
      const outcome = cloze
        ? checkCloze(input.value, pair)
        : plural
          ? checkPlural(input.value, pair)
          : checkTyped(input.value, pair);
      resolve(outcome, pair);
    }
  });

  skipButton.addEventListener("click", () => {
    const pair = currentPair(state);
    if (!ended && phase === "asking" && pair) {
      resolve("wrong", pair);
    }
  });

  // I pulsanti dei caratteri non devono rubare il fuoco all'input.
  charsEl.addEventListener("pointerdown", (event) => event.preventDefault());
  charsEl.addEventListener("click", (event) => {
    const char = (event.target as HTMLElement).closest<HTMLElement>("[data-char]")?.dataset.char;
    if (!char || phase !== "asking") {
      return;
    }
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    input.setRangeText(char, start, end, "end");
    input.focus();
  });

  // Come per i caratteri speciali: i pulsanti non rubano il fuoco all'input.
  toolsEl?.addEventListener("pointerdown", (event) => event.preventDefault());
  toolsEl?.addEventListener("click", async (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-tool]");
    const pair = answeredPair;
    if (!button || !pair || ended || phase !== "feedback") {
      return;
    }
    if (button.dataset.tool === "speak") {
      speakTarget(pair, { interrupt: true });
    } else {
      const copied = await copyText(pair.target);
      setIconLabel(
        button,
        copied ? "check" : "x",
        t(copied ? "typing.copied" : "typing.copyFailed"),
        { size: 18 },
      );
    }
  });

  exitButton.addEventListener("click", () => {
    ended = true;
    window.clearTimeout(nextTimer);
    stopSpeech();
    onExit();
  });

  renderCard();
}
