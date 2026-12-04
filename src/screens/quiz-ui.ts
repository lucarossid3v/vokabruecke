import type { QuizOutcome, QuizState } from "../game/quiz";
import { splitSentence } from "../game/sentences";
import { t } from "../i18n";
import { escapeHtml, icon, type IconName } from "./icons";

// Parti comuni ai quiz a carte: barra in alto, pannello di esito, frase con la
// parola evidenziata.

// Una funzione: i testi si leggono nella lingua del momento.
export const quizHeader = (): string => `
  <header class="app-bar">
    <button type="button" class="icon-button game__exit-button" aria-label="${t("quiz.exit")}">${icon("x", 24)}</button>
    <div class="progress" role="progressbar" aria-label="${t("quiz.progress")}" aria-valuemin="0" aria-valuenow="0">
      <span class="progress__fill"></span>
    </div>
    <span class="app-bar__count"></span>
  </header>`;

// Il riempimento conta le carte indovinate: non torna indietro quando una carta
// sbagliata rientra in coda.
export function renderQuizProgress(root: HTMLElement, state: QuizState): void {
  const done = state.matched.size;
  const total = state.pairs.length;
  const bar = root.querySelector<HTMLElement>(".app-bar .progress");
  const fill = root.querySelector<HTMLElement>(".app-bar .progress__fill");
  const count = root.querySelector<HTMLElement>(".app-bar__count");
  bar?.setAttribute("aria-valuemax", String(total));
  bar?.setAttribute("aria-valuenow", String(done));
  if (fill) {
    fill.style.width = `${total > 0 ? (done / total) * 100 : 0}%`;
  }
  if (count) {
    count.textContent = `${done} / ${total}`;
  }
}

const OUTCOME_ICONS: Record<QuizOutcome, IconName> = {
  correct: "circle-check",
  partial: "circle-alert",
  wrong: "circle-x",
};

// Il pannello di esito: messaggio (annunciato) più le azioni passate.
export function feedbackMarkup(actions: string): string {
  return `
    <div class="feedback">
      <div class="feedback__message" aria-live="polite">
        <p class="feedback__head"></p>
        <p class="feedback__text"></p>
      </div>
      ${actions}
    </div>`;
}

export interface FeedbackContent {
  // Titolo al posto di quello dell'esito (giusto, quasi, sbagliato).
  title?: string;
  text?: string;
  // Parte finale del testo, in grassetto (la risposta giusta).
  strong?: string;
  // Nota a destra del titolo ("Tentativo 1 di 3").
  meta?: string;
}

// `null` svuota il pannello: resta solo il contenitore delle azioni, senza fondo.
export function setFeedback(
  panel: HTMLElement,
  outcome: QuizOutcome | null,
  content: FeedbackContent = {},
): void {
  const head = panel.querySelector<HTMLElement>(".feedback__head");
  const text = panel.querySelector<HTMLElement>(".feedback__text");
  if (!head || !text) {
    return;
  }
  if (!outcome) {
    delete panel.dataset.tone;
    head.innerHTML = "";
    text.innerHTML = "";
    head.hidden = true;
    text.hidden = true;
    return;
  }
  const { title = t(`quiz.${outcome}`), text: body = "", strong, meta } = content;
  panel.dataset.tone = outcome;
  head.innerHTML = `${icon(OUTCOME_ICONS[outcome], 22)}<span>${escapeHtml(title)}</span>${
    meta ? `<span class="feedback__meta">${escapeHtml(meta)}</span>` : ""
  }`;
  text.innerHTML = `${escapeHtml(body)}${strong ? `<strong>${escapeHtml(strong)}</strong>` : ""}`;
  head.hidden = false;
  text.hidden = !body && !strong;
}

// La frase tedesca con la parola della lacuna sottolineata nel colore dell'esito.
export function renderSolvedSentence(
  element: HTMLElement,
  target: string,
  blank: string,
  outcome: QuizOutcome,
): void {
  const parts = splitSentence(target, blank);
  if (!parts) {
    element.textContent = target;
    return;
  }
  const [before, word, after] = parts;
  element.innerHTML = `${escapeHtml(before)}<span class="quiz__blank quiz__blank--${outcome}">${escapeHtml(word)}</span>${escapeHtml(after)}`;
}
