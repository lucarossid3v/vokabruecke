import type { GameResult, WordPair } from "../game/types";
import { articleHint, articleOf } from "../game/nouns";
import { languagesOf } from "../game/languages";
import { languageName } from "../game/profiles";
import { glossFor } from "../game/catalog";
import {
  answerQuiz,
  buildQuizResult,
  createQuiz,
  currentPair,
  type QuizOutcome,
  type QuizState,
} from "../game/quiz";
import {
  isRecognitionDebug,
  listen as startListening,
  onRecognitionLog,
  recognitionLog,
  releaseMic,
  type Listening,
} from "../game/recognition";
import { copyText } from "../game/clipboard";
import { checkSpoken } from "../game/spoken";
import { isSpeechAvailable, speakTarget, stopSpeech } from "../game/speech";
import { t } from "../i18n";
import { icon, setIconLabel, type IconName } from "./icons";
import {
  feedbackMarkup,
  quizHeader,
  renderQuizProgress,
  setFeedback,
  type FeedbackContent,
} from "./quiz-ui";

// Tentativi per carta: al terzo fallito la carta si chiude con l'esito migliore.
const MAX_ATTEMPTS = 3;
const RANK: Record<QuizOutcome, number> = { wrong: 0, partial: 1, correct: 2 };

export interface SpeakingScreenOptions {
  onFinish: (result: GameResult) => void;
  onExit: () => void;
}

// Parlato: parole, si vede l'italiano e si dice il tedesco; frasi, si vede la
// frase tedesca e si legge ad alta voce. L'avanzamento è sempre a tap: su iOS la
// voce parte solo da un gesto dell'utente.
export function renderSpeakingGame(
  root: HTMLElement,
  pairs: WordPair[],
  options: SpeakingScreenOptions,
): void {
  const { onFinish, onExit } = options;
  const state: QuizState = createQuiz(pairs);
  let phase: "asking" | "feedback" = "asking";
  let attempts = 0;
  let best: QuizOutcome = "wrong";
  let listening: Listening | null = null;
  // La coppia appena risposta: `answerQuiz` sposta già lo stato sulla successiva.
  let answeredPair: WordPair | null = null;
  let finished = false;
  let ended = false;

  root.innerHTML = `
    <div class="game quiz">
      ${quizHeader()}
      <div class="quiz__card">
        <p class="quiz__prompt"></p>
        <p class="quiz__word"></p>
        <p class="quiz__translation"></p>
        <div class="quiz__tools">
          ${isSpeechAvailable() ? `<button type="button" class="pill-button" data-tool="speak">${icon("volume-2", 18)}<span>${t("quiz.listen")}</span></button>` : ""}
        </div>
        <dl class="quiz__gloss" hidden></dl>
      </div>
      <div class="quiz__dock">
        ${feedbackMarkup(`
          <p class="speak__heard" hidden></p>
          <button type="button" class="button button--secondary" data-action="accept" hidden>${t("speaking.saidRight")}</button>
          <button type="button" class="button button--primary quiz__next" hidden></button>`)}
        <button type="button" class="button button--primary speak__mic"></button>
        <div class="quiz__actions speak__actions">
          <button type="button" class="button button--secondary quiz__skip" data-action="skip">${t("quiz.dontKnow")}</button>
        </div>
      </div>
      ${
        isRecognitionDebug
          ? `<pre class="speak__debug"></pre><button type="button" class="button button--secondary speak__debug-copy">${t("speaking.copyLog")}</button>`
          : ""
      }
    </div>
  `;

  const gameEl = root.querySelector<HTMLElement>(".game");
  const exitButton = root.querySelector<HTMLButtonElement>(".game__exit-button");
  const promptEl = root.querySelector<HTMLElement>(".quiz__prompt");
  const wordEl = root.querySelector<HTMLElement>(".quiz__word");
  const hintEl = root.querySelector<HTMLElement>(".quiz__translation");
  const heardEl = root.querySelector<HTMLElement>(".speak__heard");
  const feedbackEl = root.querySelector<HTMLElement>(".feedback");
  const glossEl = root.querySelector<HTMLElement>(".quiz__gloss");
  const toolsEl = root.querySelector<HTMLElement>(".quiz__tools");
  const micButton = root.querySelector<HTMLButtonElement>(".speak__mic");
  const actionsEl = root.querySelector<HTMLElement>(".speak__actions");
  const skipButton = root.querySelector<HTMLButtonElement>("[data-action=skip]");
  const acceptButton = root.querySelector<HTMLButtonElement>("[data-action=accept]");
  const nextButton = root.querySelector<HTMLButtonElement>(".quiz__next");
  if (
    !gameEl ||
    !exitButton ||
    !promptEl ||
    !wordEl ||
    !hintEl ||
    !heardEl ||
    !feedbackEl ||
    !glossEl ||
    !toolsEl ||
    !micButton ||
    !actionsEl ||
    !skipButton ||
    !acceptButton ||
    !nextButton
  ) {
    throw new Error("Struttura DOM del gioco non valida");
  }

  function renderProgress(): void {
    renderQuizProgress(root, state);
  }

  function showFeedback(outcome: QuizOutcome | null, content?: FeedbackContent): void {
    setFeedback(feedbackEl!, outcome, content);
  }

  function setHeard(text: string | null): void {
    heardEl!.textContent = text === null ? "" : t("speaking.heard", { text: text || "…" });
    heardEl!.hidden = text === null;
  }

  // I termini della frase con la traduzione, se il file delle frasi li ha.
  function renderGloss(pair: WordPair | null): void {
    const gloss = pair ? glossFor(pair) : [];
    glossEl!.replaceChildren(
      ...gloss.flatMap(({ term, translation }) => {
        const word = document.createElement("dt");
        word.textContent = term;
        const meaning = document.createElement("dd");
        meaning.textContent = translation;
        return [word, meaning];
      }),
    );
    glossEl!.hidden = gloss.length === 0;
  }

  function setMic(label: string, name: IconName = "mic", active = false): void {
    setIconLabel(micButton!, name, label, { size: 22 });
    micButton!.classList.toggle("speak__mic--active", active);
  }

  function renderCard(): void {
    const pair = currentPair(state);
    if (!pair) {
      return;
    }
    phase = "asking";
    attempts = 0;
    best = "wrong";
    answeredPair = null;
    renderProgress();

    const sentence = pair.blank !== undefined;
    if (sentence) {
      promptEl!.textContent = t("speaking.readAloud");
      wordEl!.textContent = pair.target;
      hintEl!.textContent = pair.source;
    } else {
      promptEl!.textContent = t("speaking.sayIn", {
        language: languageName(languagesOf(pair.packId).target),
      });
      wordEl!.textContent = pair.source;
      hintEl!.textContent = articleHint(pair, "say");
    }
    // Le frasi sono lunghe: carattere più piccolo, per non andare a capo troppo.
    wordEl!.classList.toggle("quiz__word--sentence", (wordEl!.textContent ?? "").length > 22);
    setHeard(null);
    showFeedback(null);
    renderGloss(null);

    // Una frase si può ascoltare prima di leggerla; una parola solo dopo, o si svelerebbe.
    toolsEl!.hidden = !sentence;
    micButton!.hidden = false;
    micButton!.disabled = false;
    setMic(t("speaking.speak"));
    actionsEl!.hidden = false;
    skipButton!.hidden = false;
    acceptButton!.hidden = true;
    nextButton!.hidden = true;
  }

  function resolve(outcome: QuizOutcome, pair: WordPair): void {
    listening?.stop();
    listening = null;
    phase = "feedback";
    answeredPair = pair;
    finished = answerQuiz(state, outcome);
    renderProgress();
    speakTarget(pair, { interrupt: true });

    const article = articleOf(pair);
    if (outcome === "correct") {
      showFeedback(outcome, { strong: pair.target });
    } else if (outcome === "partial" && article) {
      showFeedback(outcome, { text: t("quiz.articleIs", { article }), strong: pair.target });
    } else {
      showFeedback(outcome, { text: t("quiz.rightAnswer"), strong: pair.target });
    }
    // Nelle frasi la frase tedesca è già sulla carta: lì sotto va la traduzione.
    wordEl!.textContent =
      pair.blank !== undefined ? pair.target : `${pair.source} → ${pair.target}`;
    hintEl!.textContent = "";
    renderGloss(pair);

    toolsEl!.hidden = false;
    micButton!.hidden = true;
    actionsEl!.hidden = true;
    acceptButton!.hidden = true;
    setIconLabel(nextButton!, "arrow-right", t(finished ? "quiz.finish" : "quiz.next"), {
      trailing: true,
    });
    nextButton!.hidden = false;
  }

  async function listen(): Promise<void> {
    const pair = currentPair(state);
    if (ended || phase !== "asking" || !pair) {
      return;
    }
    // Secondo tap mentre ascolta: ferma e valuta quello che c'è.
    if (listening) {
      listening.stop();
      return;
    }

    const session = startListening(languagesOf(pair.packId).target);
    listening = session;
    setMic(t("speaking.listening"), "mic", true);
    showFeedback(null);
    setHeard(null);
    skipButton!.disabled = true;
    acceptButton!.disabled = true;

    let alternatives: string[] | null = null;
    let problem = "";
    try {
      alternatives = await session.result;
    } catch (error) {
      problem = error instanceof Error ? error.message : t("recognition.failed");
    }

    // La carta può essere cambiata, o la schermata chiusa, durante l'ascolto.
    if (ended || listening !== session || phase !== "asking") {
      return;
    }
    listening = null;
    skipButton!.disabled = false;
    acceptButton!.disabled = false;

    if (!alternatives) {
      // Nessun tentativo consumato: errori di microfono o silenzio non contano.
      showFeedback("partial", { title: t("common.retry"), text: problem });
      setMic(t("common.retry"), "rotate-ccw");
      return;
    }

    const { outcome, heard } = checkSpoken(alternatives, pair);
    setHeard(heard);
    attempts += 1;
    if (RANK[outcome] > RANK[best]) {
      best = outcome;
    }

    if (outcome === "correct" || attempts >= MAX_ATTEMPTS) {
      resolve(outcome === "correct" ? "correct" : best, pair);
      return;
    }

    showFeedback(outcome === "partial" ? "partial" : "wrong", {
      title: t(outcome === "partial" ? "quiz.partial" : "speaking.notQuite"),
      meta: t("speaking.attempt", { number: attempts, max: MAX_ATTEMPTS }),
    });
    setMic(t("common.retry"), "rotate-ccw");
    // Il riconoscitore a volte sbaglia: dopo un tentativo si può correggere a mano.
    acceptButton!.hidden = false;
  }

  function leave(): void {
    ended = true;
    releaseMic();
    listening?.stop();
    listening = null;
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
    if (ended) {
      return;
    }
    const target = event.target as HTMLElement;
    if (target.closest(".speak__mic")) {
      void listen();
      return;
    }
    const tool = target.closest<HTMLElement>("[data-tool]");
    if (tool) {
      // Prima della risposta si ascolta la frase della carta, dopo quella appena risposta.
      const pair = answeredPair ?? currentPair(state);
      if (pair) {
        speakTarget(pair, { interrupt: true });
      }
      return;
    }
    const action = target.closest<HTMLElement>("[data-action]")?.dataset.action;
    const pair = currentPair(state);
    if (phase !== "asking" || !pair) {
      return;
    }
    if (action === "skip") {
      resolve("wrong", pair);
    } else if (action === "accept") {
      resolve("correct", pair);
    }
  });

  if (isRecognitionDebug) {
    const debugEl = root.querySelector<HTMLElement>(".speak__debug");
    const copyButton = root.querySelector<HTMLButtonElement>(".speak__debug-copy");
    const showLog = (): void => {
      if (debugEl) {
        debugEl.textContent = recognitionLog().slice(-40).join("\n");
        debugEl.scrollTop = debugEl.scrollHeight;
      }
    };
    const unsubscribe = onRecognitionLog(showLog);
    exitButton.addEventListener("click", unsubscribe);
    copyButton?.addEventListener("click", () => {
      void copyText(recognitionLog().join("\n")).then((ok) => {
        copyButton.textContent = t(ok ? "speaking.logCopied" : "typing.copyFailed");
      });
    });
    showLog();
  }

  renderCard();
}
