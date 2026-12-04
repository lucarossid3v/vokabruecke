import type { Direction, GameMode, GameOptions, CollectionMeta, WordPair } from "../game/types";
import { STREAK_BONUS_FROM, TIMED_SECONDS } from "../game/engine";
import {
  passiveLists,
  QUICK_GAME_PAIRS,
  caseGroups,
  chatWordCollections,
  lessonGroups,
  referenceGroups,
  hasPlayablePairs,
  passiveWordCollections,
  sentenceGroups,
  wordGroups,
} from "../game/catalog";
import {
  activeCourse,
  availableCourses,
  courseKey,
  inActiveCourse,
  setActiveCourse,
} from "../game/course";
import { languageLabel } from "../game/languages";
import { modeSupported, supportsMode } from "../game/nouns";
import { languageName, profileFor } from "../game/profiles";
import { t, tn } from "../i18n";
import { countDue, countDueByCollection, MAX_REVIEW_PAIRS } from "../game/progress";
import { isRecognitionAvailable } from "../game/recognition";
import { isSpeechAvailable } from "../game/speech";
import { segmented } from "./controls";
import { icon, setIconLabel, type IconName } from "./icons";
import { checkChatAvailable } from "../game/ollama";
import { renderChatHome } from "./chat";
import { renderPassiveList } from "./passive";
import { renderReferenceList } from "./reference";
import { renderSettings } from "./settings";
import { renderPacks } from "./packs";

// Nome e descrizione stanno nei dizionari (`modes.<modalità>`).
const MODES: { value: GameMode; icon: IconName }[] = [
  { value: "match", icon: "arrow-left-right" },
  { value: "articles", icon: "tags" },
  { value: "cases", icon: "blocks" },
  { value: "typing", icon: "keyboard" },
  { value: "listening", icon: "headphones" },
  { value: "plurals", icon: "layers" },
  { value: "cloze", icon: "text-cursor-input" },
  { value: "speaking", icon: "mic" },
];

function directions(): { value: Direction; label: string }[] {
  const course = activeCourse();
  const source = languageLabel(course.source);
  const target = languageLabel(course.target);
  return [
    { value: "forward", label: `${source} → ${target}` },
    { value: "backward", label: `${target} → ${source}` },
    { value: "mixed", label: t("menu.mixed") },
  ];
}

// Scelte fatte nel menu: restano in memoria finché la pagina è aperta, così dopo
// una partita si rigioca con le stesse opzioni.
const choices = {
  direction: "forward" as Direction,
  repeat: false,
  similar: false,
  timed: false,
  // Abbinamento: solo le ultime `lastCount` coppie della raccolta.
  lastOnly: false,
  lastCount: 20,
  // Frasi: versione facile invece di quella normale.
  easy: false,
  // Parlato: frasi invece di parole.
  sentences: false,
};

interface MenuContext {
  root: HTMLElement;
  onSelect: (collection: CollectionMeta, options: GameOptions) => void;
  onReview: (options: GameOptions) => void;
  onQuick: (options: GameOptions) => void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) {
    element.className = className;
  }
  if (text !== undefined) {
    element.textContent = text;
  }
  return element;
}

function button(className: string, text: string, onClick: () => void): HTMLButtonElement {
  const element = el("button", className, text);
  element.type = "button";
  element.addEventListener("click", onClick);
  return element;
}

function iconSpan(className: string, name: IconName, size?: number): HTMLSpanElement {
  const span = el("span", className);
  span.innerHTML = icon(name, size);
  return span;
}

// Riga con tessera icona, nome, descrizione, badge facoltativo e freccia.
function modeRow(
  name: IconName,
  label: string,
  description: string,
  onClick: () => void,
  { due = 0, disabled = false }: { due?: number; disabled?: boolean } = {},
): HTMLButtonElement {
  const row = button("mode-row", "", onClick);
  row.disabled = disabled;
  const text = el("span", "mode-row__text");
  text.append(el("span", "mode-row__name", label), el("span", "mode-row__desc", description));
  row.append(iconSpan("mode-row__icon", name, 22), text);
  if (due > 0) {
    const badge = el("span", "badge", String(due));
    badge.setAttribute("aria-label", tn("menu.pairsToReview", due));
    row.append(badge);
  }
  if (!disabled) {
    row.append(iconSpan("chevron", "chevron-right"));
  }
  return row;
}

function backButton(onClick: () => void): HTMLButtonElement {
  const back = button("icon-button", "", onClick);
  back.innerHTML = icon("arrow-left", 24);
  back.setAttribute("aria-label", t("common.back"));
  return back;
}

// Direzione, ripetizione e tempo valgono solo per l'abbinamento; le parole
// simili anche per l'ascolto. Per le altre modalità restano ai valori neutri.
function gameOptions(mode: GameMode): GameOptions {
  const isMatch = mode === "match";
  return {
    mode,
    direction: isMatch ? choices.direction : "forward",
    repeat: isMatch && (choices.repeat || choices.timed),
    timed: isMatch && choices.timed,
    similar: (isMatch || mode === "listening") && choices.similar,
    last: isMatch && choices.lastOnly ? choices.lastCount : undefined,
  };
}

// Senza sintesi vocale l'ascolto non è giocabile; il parlato richiede il
// riconoscimento vocale (assente su Firefox).
function isAvailable(mode: GameMode): boolean {
  if (mode === "listening") {
    return isSpeechAvailable(activeCourse().target);
  }
  if (mode === "speaking") {
    return isRecognitionAvailable();
  }
  return true;
}

// Le coppie del corso attivo che la modalità sa giocare.
function playableIn(mode: GameMode): (pair: WordPair) => boolean {
  return (pair) => inActiveCourse(pair.packId) && supportsMode(mode, pair);
}

// Il conteggio dipende dalla modalità: der/die/das gioca solo i sostantivi.
function dueCount(mode: GameMode): number {
  return countDue(undefined, playableIn(mode));
}

// Le modalità della lingua d'arrivo del corso: quelle grammaticali solo dove ci sono.
function courseModes() {
  const target = activeCourse().target;
  const profile = profileFor(target);
  const language = languageName(target);
  return MODES.filter((mode) => modeSupported(mode.value, profile)).map((mode) => ({
    ...mode,
    label: t(`modes.${mode.value}.label`),
    description: t(`modes.${mode.value}.description`, { language }),
  }));
}

function section(title: string, ...children: HTMLElement[]): HTMLElement {
  const wrapper = el("section", "menu__section");
  wrapper.append(el("h2", "section-title", title), ...children);
  return wrapper;
}

// Riga con interruttore: nome, una riga che dice l'effetto, checkbox `role=switch`.
function toggle(
  label: string,
  description: string,
  checked: boolean,
  onChange: (value: boolean) => void,
) {
  const row = el("label", "switch-row");
  const text = el("span", "switch-row__text");
  const desc = el("span", "switch-row__desc", description);
  text.append(el("span", "switch-row__name", label), desc);
  const input = el("input", "switch");
  input.type = "checkbox";
  input.setAttribute("role", "switch");
  input.checked = checked;
  input.addEventListener("change", () => onChange(input.checked));
  row.append(text, input);
  const item = el("li");
  item.append(row);
  return { item, input, desc };
}

// Riga con un campo numerico (intero ≥ 1): resta in memoria l'ultimo valore valido.
function numberRow(label: string, value: number, onChange: (value: number) => void) {
  const row = el("label", "switch-row");
  const text = el("span", "switch-row__text");
  text.append(el("span", "switch-row__name", label));
  const input = el("input", "count-input");
  input.type = "number";
  input.inputMode = "numeric";
  input.min = "1";
  input.step = "1";
  input.value = String(value);
  input.addEventListener("input", () => {
    const parsed = Math.floor(Number(input.value));
    if (parsed >= 1) {
      onChange(parsed);
    }
  });
  row.append(text, input);
  const item = el("li");
  item.append(row);
  return { item };
}

function switchGroup(...items: HTMLElement[]): HTMLElement {
  const list = el("ul", "list-group");
  list.append(...items);
  return list;
}

function collectionList(
  ctx: MenuContext,
  mode: GameMode,
  collections: CollectionMeta[],
): HTMLElement {
  const due = countDueByCollection(undefined, playableIn(mode));
  const list = el("ul", "list-group");
  for (const collection of collections) {
    const item = el("li");
    const row = button("list-item", "", () => ctx.onSelect(collection, gameOptions(mode)));
    row.append(el("span", "list-item__text", collection.name));
    const count = due.get(collection.id) ?? 0;
    if (count > 0) {
      row.append(el("span", "list-item__meta", t("menu.toReview", { count })));
    }
    row.append(iconSpan("chevron", "chevron-right"));
    item.append(row);
    list.append(item);
  }
  return list;
}

function notice(text?: string): HTMLElement {
  const element = el("p", "menu__notice", text);
  element.setAttribute("role", "status");
  element.hidden = !text;
  return element;
}

function show(ctx: MenuContext, content: HTMLElement): void {
  ctx.root.replaceChildren(content);
  window.scrollTo(0, 0);
}

function showHome(ctx: MenuContext, message?: string): void {
  const menu = el("div", "menu");

  const header = el("div", "menu__header");
  const title = el("h1", "menu__title");
  const logo = el("img", "menu__logo");
  logo.src = `${import.meta.env.BASE_URL}favicon.svg`;
  logo.alt = "";
  logo.width = 40;
  logo.height = 40;
  title.append(logo, "Vokabrücke");
  const settings = button("icon-button", "", () => renderSettings(ctx.root, () => showHome(ctx)));
  settings.innerHTML = icon("settings", 24);
  settings.setAttribute("aria-label", t("settings.title"));
  const headerRow = el("div", "menu__header-row");
  headerRow.append(title, settings);
  header.append(headerRow, el("p", "menu__subtitle", t("menu.subtitle")));

  const modes = courseModes();
  const available = modes.filter((mode) => isAvailable(mode.value));
  const dueByMode = new Map(available.map((mode) => [mode.value, dueCount(mode.value)]));

  const list = el("ul", "menu__modes");
  for (const mode of modes) {
    const supported = dueByMode.has(mode.value);
    // Senza raccolte adatte la modalità resta aperta solo se ha coppie da ripassare.
    const empty = supported && !dueByMode.get(mode.value) && !hasPlayablePairs(mode.value);
    const enabled = supported && !empty;
    const description = !supported
      ? t("common.unsupportedBrowser")
      : empty
        ? t("menu.noCollections")
        : mode.description;
    const item = el("li");
    item.append(
      modeRow(mode.icon, mode.label, description, () => showMode(ctx, mode.value), {
        due: dueByMode.get(mode.value),
        disabled: !enabled,
      }),
    );
    list.append(item);
  }

  const reference = button("list-item", "", () =>
    renderReferenceList(ctx.root, () => showHome(ctx)),
  );
  const referenceText = el("span", "list-item__text list-item__text--stacked");
  referenceText.append(
    el("span", undefined, t("reference.title")),
    el("span", "list-item__meta", t("menu.referenceDesc")),
  );
  reference.append(
    iconSpan("list-item__lead", "book-open"),
    referenceText,
    iconSpan("chevron", "chevron-right"),
  );
  const referenceList = el("ul", "list-group");
  if (referenceGroups().length > 0 || lessonGroups().length > 0) {
    const referenceItem = el("li");
    referenceItem.append(reference);
    referenceList.append(referenceItem);
  }

  const course = activeCourse();
  const hasSpeech = isSpeechAvailable(course.target);
  const hasPassive = passiveLists().length > 0;
  const passiveItem = el("li");
  passiveItem.append(
    modeRow(
      "headphones",
      t("passive.title"),
      !hasSpeech
        ? t("common.unsupportedBrowser")
        : hasPassive
          ? t("menu.passiveDesc", {
              target: languageName(course.target),
              source: languageName(course.source),
            })
          : t("menu.passiveNone"),
      () => renderPassiveList(ctx.root, () => showHome(ctx)),
      { disabled: !hasSpeech || !hasPassive },
    ),
  );
  referenceList.append(passiveItem);

  const packsItem = el("li");
  packsItem.append(
    modeRow("package", t("packs.title"), t("menu.packsDesc"), () =>
      renderPacks(ctx.root, () => showHome(ctx)),
    ),
  );
  referenceList.append(packsItem);

  const courses = availableCourses();
  if (courses.length > 1) {
    const selector = segmented(
      t("menu.course"),
      "course",
      courses.map((option) => ({
        value: courseKey(option),
        label: `${languageLabel(option.source)} → ${languageLabel(option.target)}`,
      })),
      courseKey(course),
      (value) => {
        setActiveCourse(courses.find((option) => courseKey(option) === value)!);
        showHome(ctx);
      },
    );
    header.append(selector);
  }

  menu.append(
    header,
    notice(message),
    reviewCard(ctx, dueByMode),
    section(t("menu.modes"), list),
    section(t("menu.browse"), referenceList),
  );
  show(ctx, menu);

  // La chat compare solo se Ollama risponde (opzione accesa, origine e modello giusti).
  void checkChatAvailable().then((available) => {
    // La chat c'è per le lingue d'arrivo con i prompt.
    if (!available || !menu.isConnected || !profileFor(course.target).chat) {
      return;
    }
    const chatItem = el("li");
    chatItem.append(
      modeRow(
        "message-circle",
        t("chat.title", { language: languageName(course.target) }),
        t("menu.chatDesc"),
        () => renderChatHome(ctx.root, () => showHome(ctx)),
      ),
    );
    referenceList.append(chatItem);
  });
}

// Ripasso del giorno: il totale delle coppie in scadenza e un tocco per
// ripassare con la modalità che ne ha di più.
function reviewCard(ctx: MenuContext, dueByMode: Map<GameMode, number>): HTMLElement {
  const card = el("section", "review-card");
  card.setAttribute("aria-label", t("menu.dailyReview"));
  const total = countDue(undefined, (pair) => inActiveCourse(pair.packId));
  const label = el("p", "review-card__label", t("menu.dailyReview"));
  const count = el("p", "review-card__count");
  if (total === 0) {
    count.append(el("span", "review-card__done", t("menu.allDone")));
    card.append(label, count);
    return card;
  }
  count.append(String(total), " ", el("span", undefined, tn("menu.dueUnit", total)));
  card.append(label, count);

  let best: GameMode | undefined;
  for (const [mode, due] of dueByMode) {
    if (due > 0 && (best === undefined || due > dueByMode.get(best)!)) {
      best = mode;
    }
  }
  const info = courseModes().find((mode) => mode.value === best);
  if (best && info) {
    const mode = best;
    const start = button("button button--primary", "", () => ctx.onReview(gameOptions(mode)));
    setIconLabel(start, "repeat", t("menu.reviewWith", { mode: info.label }));
    card.append(start);
  }
  return card;
}

function showMode(ctx: MenuContext, mode: GameMode, message?: string): void {
  const info = courseModes().find((candidate) => candidate.value === mode);
  if (!info) {
    return;
  }
  const menu = el("div", "menu");

  const bar = el("div", "menu__bar");
  bar.append(
    backButton(() => showHome(ctx)),
    el("h1", "menu__mode-title", info.label),
  );

  const due = dueCount(mode);
  const review = modeRow(
    "repeat",
    t("menu.dailyReview"),
    due === 0
      ? t("menu.nothingDue")
      : due > MAX_REVIEW_PAIRS
        ? t("menu.partDue", { max: MAX_REVIEW_PAIRS, total: due })
        : tn("menu.pairsDue", due),
    () => ctx.onReview(gameOptions(mode)),
    { disabled: due === 0 },
  );
  review.classList.add("menu__review");

  menu.append(bar, notice(message), review);
  if (mode === "match") {
    const quick = modeRow(
      "zap",
      t("menu.quickGame"),
      t("menu.quickDesc", { count: QUICK_GAME_PAIRS }),
      () => ctx.onQuick(gameOptions(mode)),
    );
    quick.classList.add("menu__review");
    menu.append(quick);
  }

  // Raccolte di parole o frasi: l'area si rifà quando cambia la scelta Parole/Frasi o
  // Normale/Facile.
  const collections = el("div", "menu__collections-area");

  function renderCollections(): void {
    if (mode === "cloze" || (mode === "speaking" && choices.sentences)) {
      const difficulty = segmented(
        t("menu.difficulty"),
        "difficulty",
        [
          { value: "normal", label: t("menu.normal") },
          { value: "easy", label: t("menu.easy") },
        ],
        choices.easy ? "easy" : "normal",
        (value) => {
          choices.easy = value === "easy";
          renderCollections();
        },
      );
      const groups = sentenceGroups(choices.easy).map((group) =>
        section(group.title, collectionList(ctx, mode, group.collections)),
      );
      collections.replaceChildren(difficulty, ...groups);
    } else if (mode === "cases") {
      collections.replaceChildren(
        ...caseGroups().map((group) =>
          section(group.title, collectionList(ctx, mode, group.collections)),
        ),
      );
    } else {
      const chatWords = chatWordCollections();
      const passiveWords = passiveWordCollections();
      collections.replaceChildren(
        ...wordGroups().map((group) =>
          section(group.title, collectionList(ctx, mode, group.collections)),
        ),
        ...(passiveWords.length > 0
          ? [section(t("menu.fromPassive"), collectionList(ctx, mode, passiveWords))]
          : []),
        ...(chatWords.length > 0
          ? [section(t("menu.fromChat"), collectionList(ctx, mode, chatWords))]
          : []),
      );
    }
  }

  if (mode === "match") {
    const direction = segmented(
      t("menu.direction"),
      "direction",
      directions(),
      choices.direction,
      (value) => {
        choices.direction = value as Direction;
      },
    );
    const similar = toggle(t("menu.similar"), t("menu.similarDesc"), choices.similar, (value) => {
      choices.similar = value;
    });
    const repeat = toggle(t("menu.repeat"), "", choices.repeat || choices.timed, (value) => {
      choices.repeat = value;
    });
    // A tempo le coppie si ripetono sempre: l'opzione è implicita.
    const renderRepeat = (): void => {
      repeat.input.checked = choices.repeat || choices.timed;
      repeat.input.disabled = choices.timed;
      repeat.desc.textContent = choices.timed ? t("menu.repeatTimed") : t("menu.repeatDesc");
    };
    const timed = toggle(
      t("menu.timed"),
      t("menu.timedDesc", { seconds: TIMED_SECONDS, streak: STREAK_BONUS_FROM }),
      choices.timed,
      (value) => {
        choices.timed = value;
        if (value) {
          choices.repeat = true;
        }
        renderRepeat();
      },
    );
    renderRepeat();
    const lastCount = numberRow(t("menu.howMany"), choices.lastCount, (value) => {
      choices.lastCount = value;
    });
    const lastOnly = toggle(
      t("menu.lastOnly"),
      t("menu.lastOnlyDesc"),
      choices.lastOnly,
      (value) => {
        choices.lastOnly = value;
        lastCount.item.hidden = !value;
      },
    );
    lastCount.item.hidden = !choices.lastOnly;
    menu.append(
      section(t("menu.direction"), direction),
      section(
        t("menu.options"),
        switchGroup(similar.item, timed.item, repeat.item, lastOnly.item, lastCount.item),
      ),
    );
  } else if (mode === "listening") {
    const similar = toggle(
      t("menu.similar"),
      t("menu.similarAnswersDesc"),
      choices.similar,
      (value) => {
        choices.similar = value;
      },
    );
    menu.append(section(t("menu.options"), switchGroup(similar.item)));
  } else if (mode === "speaking") {
    const kind = segmented(
      t("menu.sayWhat"),
      "kind",
      [
        { value: "words", label: t("menu.words") },
        { value: "sentences", label: t("menu.sentences") },
      ],
      choices.sentences ? "sentences" : "words",
      (value) => {
        choices.sentences = value === "sentences";
        renderCollections();
      },
    );
    menu.append(section(t("menu.sayWhat"), kind));
  }

  renderCollections();
  menu.append(collections);
  show(ctx, menu);
}

export function renderMenu(
  root: HTMLElement,
  onSelect: (collection: CollectionMeta, options: GameOptions) => void,
  onReview: (options: GameOptions) => void,
  onQuick: (options: GameOptions) => void,
  { notice: message, mode }: { notice?: string; mode?: GameMode } = {},
): void {
  const ctx: MenuContext = { root, onSelect, onReview, onQuick };
  if (mode) {
    showMode(ctx, mode, message);
  } else {
    showHome(ctx, message);
  }
}
