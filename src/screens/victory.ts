import type { GameResult } from "../game/types";
import { t } from "../i18n";
import { escapeHtml, icon } from "./icons";

export function renderVictory(
  root: HTMLElement,
  result: GameResult,
  onReviewMistakes: () => void,
  onRestart: () => void,
): void {
  const { score, mistakes } = result;
  const timeout = result.reason === "timeout";

  const mistakesHtml =
    mistakes.length === 0
      ? ""
      : `<h2 class="section-title">${t("victory.toReview")}</h2>
         <ul class="list-group victory__mistakes">
           ${mistakes
             .map(
               ({ pair, count }) =>
                 `<li><span class="victory__pair"><strong>${escapeHtml(pair.target)}</strong> <span>${escapeHtml(pair.source)}</span></span><span class="victory__count">×${count}</span></li>`,
             )
             .join("")}
         </ul>`;

  root.innerHTML = `
    <div class="victory">
      <div class="victory__head">
        <span class="victory__badge${timeout ? " victory__badge--timeout" : ""}">${icon(timeout ? "timer" : "check", 32)}</span>
        <h1>${t(timeout ? "victory.timeUp" : "victory.complete")}</h1>
      </div>
      <div class="victory__stats">
        <div class="stat"><span class="stat__label">${t("victory.score")}</span><span class="stat__value">${score}</span></div>
        <div class="stat"><span class="stat__label">${t("victory.mistakes")}</span><span class="stat__value stat__value--${mistakes.length === 0 ? "correct" : "wrong"}">${mistakes.length}</span></div>
      </div>
      ${mistakesHtml}
      <div class="victory__actions">
        ${mistakes.length > 0 ? `<button type="button" class="button button--primary victory__button--review">${icon("repeat")}<span>${t("victory.reviewMistakes")}</span></button>` : ""}
        <button type="button" class="button button--${mistakes.length > 0 ? "secondary" : "primary"} victory__button--menu">${t("victory.backToMenu")}</button>
      </div>
    </div>
  `;

  root
    .querySelector<HTMLButtonElement>(".victory__button--review")
    ?.addEventListener("click", onReviewMistakes);
  root
    .querySelector<HTMLButtonElement>(".victory__button--menu")
    ?.addEventListener("click", onRestart);
}
