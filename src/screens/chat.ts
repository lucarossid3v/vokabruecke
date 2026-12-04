import {
  askHelp,
  CHAT_LEVELS,
  conversationToText,
  formatStamp,
  extractNewWords,
  newConversation,
  prepareSource,
  MAX_SOURCE_CHARS,
  type ChatSource,
  checkSentence,
  nextReply,
  translate,
  type ChatLevel,
  type ChatMessage,
  type Conversation,
  type HelpMessage,
  type Scenario,
} from "../game/chat";
import { loadChatWords, saveChatWords, type ChatWord } from "../game/chat-words";
import { loadCollection, wordGroups } from "../game/catalog";
import { activeCourse, courseKey, courseOf } from "../game/course";
import { stripArticle } from "../game/nouns";
import { languageName, profileFor } from "../game/profiles";
import {
  isRecognitionAvailable,
  listen as startListening,
  releaseMic,
  type Listening,
} from "../game/recognition";
import { speak, stopSpeech } from "../game/speech";
import { downloadText, slugify } from "../game/download";
import { segmented } from "./controls";
import { escapeHtml, icon, setIconLabel, type IconName } from "./icons";
import { formatNumber, t, tn } from "../i18n";

// "Leggi le risposte": resta in memoria finché la pagina è aperta.
let readAloud = true;
// Livello e argomento della conversazione libera: restano finché la pagina è aperta.
let chatLevel: ChatLevel = "A1";
let freeTopic = "";
// Testo caricato o incollato per la conversazione libera: resta finché la pagina è aperta.
let freeSource: ChatSource | null = null;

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

function button(className: string, onClick: () => void): HTMLButtonElement {
  const element = el("button", className);
  element.type = "button";
  element.addEventListener("click", onClick);
  return element;
}

function iconButton(name: IconName, label: string, onClick: () => void): HTMLButtonElement {
  const element = button("icon-button", onClick);
  element.innerHTML = icon(name, 24);
  element.setAttribute("aria-label", label);
  return element;
}

// Parole già note (raccolte e salvate dalla chat), per non riproporle.
let knownWords: { course: string; words: Set<string> } | null = null;

function bareWord(word: string): string {
  const profile = profileFor(activeCourse().target);
  return stripArticle(word.trim(), profile).toLowerCase().trim();
}

function isKnown(word: string): boolean {
  const course = courseKey(activeCourse());
  if (knownWords?.course !== course) {
    knownWords = {
      course,
      words: new Set(
        wordGroups()
          .flatMap((group) => group.collections)
          .flatMap(({ id }) => loadCollection(id).map((pair) => bareWord(pair.target))),
      ),
    };
  }
  return (
    knownWords.words.has(bareWord(word)) ||
    loadChatWords(activeCourse()).some((saved) => bareWord(saved.target) === bareWord(word))
  );
}

// Carica un file o incolla un testo da cui parte la conversazione. `onChange` riceve il testo
// pronto, o null quando lo si toglie.
function sourceControls(
  persona: string,
  current: ChatSource | null,
  onChange: (source: ChatSource | null) => void,
): HTMLElement {
  const box = el("div", "chat__source-box");
  const message = el("p", "chat__source-note");
  message.hidden = true;
  const fail = (text: string): void => {
    message.textContent = text;
    message.hidden = false;
  };

  if (current) {
    const row = el("div", "chat__source-row");
    const info = el("span", "chat__source-info");
    info.append(
      el("span", "chat__source-name", current.name),
      el(
        "span",
        "list-item__meta",
        [
          t("chat.characters", { count: formatNumber(current.text.length) }),
          ...(current.truncated ? [t("chat.onlyStartUsed")] : []),
        ].join(" · "),
      ),
    );
    row.append(
      info,
      button("button button--secondary", () => onChange(null)),
    );
    row.lastElementChild!.textContent = t("chat.remove");
    box.append(row);
    if (current.truncated) {
      box.append(
        el(
          "p",
          "chat__source-note",
          t("chat.tooLong", { max: formatNumber(MAX_SOURCE_CHARS), persona }),
        ),
      );
    }
    return box;
  }

  const picker = el("input");
  picker.type = "file";
  picker.accept = ".txt,.md,text/plain,text/markdown";
  picker.hidden = true;
  picker.addEventListener("change", () => {
    const file = picker.files?.[0];
    picker.value = "";
    if (!file) {
      return;
    }
    file
      .text()
      .then((raw) => {
        const prepared = prepareSource(file.name.replace(/\.[^.]+$/, ""), raw);
        if (prepared) {
          onChange(prepared);
        } else {
          fail(t("chat.emptyFile"));
        }
      })
      .catch(() => fail(t("chat.unreadableFile")));
  });
  const load = el("button", "button button--secondary");
  load.type = "button";
  setIconLabel(load, "file-text", t("chat.loadFile"));
  load.addEventListener("click", () => picker.click());

  const paste = el("textarea", "chat__source-text");
  paste.rows = 6;
  paste.placeholder = t("chat.pasteHint", { max: formatNumber(MAX_SOURCE_CHARS) });
  paste.setAttribute("aria-label", t("chat.pastedText"));
  const use = el("button", "button button--secondary");
  use.type = "button";
  use.textContent = t("chat.useText");
  use.addEventListener("click", () => {
    const prepared = prepareSource(t("chat.pastedText"), paste.value);
    if (prepared) {
      onChange(prepared);
    } else {
      fail(t("chat.pasteFirst"));
    }
  });
  box.append(load, picker, paste, use, message);
  return box;
}

export function renderChatHome(root: HTMLElement, onBack: () => void): void {
  const course = activeCourse();
  const chat = profileFor(course.target).chat!;
  const language = languageName(course.target);
  const screen = el("div", "menu");
  const bar = el("div", "menu__bar");
  bar.append(
    iconButton("arrow-left", t("common.back"), onBack),
    el("h1", "menu__mode-title", t("chat.title", { language })),
  );

  const level = segmented(
    t("chat.level"),
    "chat-level",
    CHAT_LEVELS.map((value) => ({ value, label: value })),
    chatLevel,
    (value) => {
      chatLevel = value as ChatLevel;
    },
  );

  const topicForm = el("form", "chat__topic");
  const topic = el("input", "chat__input");
  topic.type = "text";
  topic.placeholder = t("chat.topicExample");
  topic.value = freeTopic;
  topic.autocomplete = "off";
  topic.setAttribute("aria-label", t("chat.topicLabel"));
  topic.addEventListener("input", () => {
    freeTopic = topic.value;
  });
  const free = el("button", "button button--primary");
  free.type = "submit";
  setIconLabel(free, "message-circle", t("chat.free"));
  topicForm.addEventListener("submit", (event) => {
    event.preventDefault();
    renderChat(root, { topic: freeTopic, source: freeSource ?? undefined }, onBack);
  });
  topicForm.append(topic, free);

  const hint = el("p", "menu__notice");
  const sourceBox = el("section", "menu__section chat__source");
  const updateSource = (): void => {
    hint.textContent = t(freeSource ? "chat.hintText" : "chat.hintTopic", { language });
    topic.placeholder = t(freeSource ? "chat.focusExample" : "chat.topicExample");
    sourceBox.replaceChildren(
      el("h2", "section-title", t("chat.textOptional")),
      sourceControls(chat.persona, freeSource, (next) => {
        freeSource = next;
        updateSource();
      }),
    );
  };
  updateSource();

  const toggleRow = el("label", "switch-row");
  const text = el("span", "switch-row__text");
  text.append(
    el("span", "switch-row__name", t("chat.readReplies")),
    el("span", "switch-row__desc", t("chat.readRepliesDesc")),
  );
  const input = el("input", "switch");
  input.type = "checkbox";
  input.setAttribute("role", "switch");
  input.checked = readAloud;
  input.addEventListener("change", () => {
    readAloud = input.checked;
  });
  toggleRow.append(text, input);
  const options = el("ul", "list-group");
  const optionItem = el("li");
  optionItem.append(toggleRow);
  options.append(optionItem);

  const scenarios = el("ul", "list-group");
  for (const scenario of chat.scenarios) {
    const item = el("li");
    const row = button("list-item", () => renderChat(root, { scenario }, onBack));
    const label = el("span", "list-item__text list-item__text--stacked");
    label.append(
      el("span", undefined, t(`scenarios.${scenario.id}.title`)),
      el("span", "list-item__meta", t(`scenarios.${scenario.id}.description`)),
    );
    const chevron = el("span", "chevron");
    chevron.innerHTML = icon("chevron-right");
    row.append(label, chevron);
    item.append(row);
    scenarios.append(item);
  }
  const scenarioSection = el("section", "menu__section");
  scenarioSection.append(el("h2", "section-title", t("chat.scenarios")), scenarios);
  const optionSection = el("section", "menu__section");
  optionSection.append(options);

  screen.append(bar, level, topicForm, hint, sourceBox, optionSection);
  if (chat.scenarios.length > 0) {
    screen.append(scenarioSection);
  }
  root.replaceChildren(screen);
  window.scrollTo(0, 0);
}

interface HelpPaneOptions {
  conversation: Conversation;
  // Messaggi della conversazione, riletti a ogni domanda: servono solo da contesto.
  getMessages: () => ChatMessage[];
  signal: AbortSignal;
  // Un tap su un termine lo manda al campo della conversazione.
  onInsert: (term: string) => void;
}

// Chat di aiuto nella lingua di partenza: storico e campo propri, mai scritti nella conversazione.
function createHelpPane({ conversation, getMessages, signal, onInsert }: HelpPaneOptions) {
  const messages: HelpMessage[] = [];
  const from = languageName(conversation.languages.source);
  let busy = false;
  let failed = false;

  const pane = el("div", "chat__pane");
  const log = el("div", "chat__log");
  log.setAttribute("aria-live", "polite");
  const status = el("p", "chat__status");
  status.hidden = true;

  const form = el("form", "chat__form");
  const field = el("input", "chat__input");
  field.type = "text";
  field.placeholder = t("chat.helpPlaceholder", { language: from });
  field.lang = conversation.languages.source;
  field.autocomplete = "off";
  field.setAttribute("aria-label", t("chat.helpLabel"));
  const sendButton = el("button", "chat__send");
  sendButton.type = "submit";
  sendButton.innerHTML = icon("send", 22);
  sendButton.setAttribute("aria-label", t("chat.send"));
  form.append(field, sendButton);

  const dock = el("div", "quiz__dock chat__dock");
  dock.append(status, form);
  pane.append(log, dock);

  function render(): void {
    log.replaceChildren();
    const intro = el("div", "chat__msg chat__msg--assistant");
    intro.append(el("p", "chat__text", t("chat.helpIntro", { language: from })));
    log.append(intro);
    for (const message of messages) {
      const bubble = el("div", `chat__msg chat__msg--${message.role}`);
      bubble.append(el("p", "chat__text", message.text));
      if (message.terms?.length) {
        const terms = el("ul", "chat__terms");
        for (const term of message.terms) {
          const item = el("li", "chat__term-row");
          const use = button("chat__term", () => onInsert(term.term));
          use.append(el("strong", undefined, term.term));
          if (term.translation) {
            use.append(el("span", "chat__term-it", term.translation));
          }
          use.title = t("chat.useInChat");
          const listen = iconButton(
            "volume-2",
            t("chat.listenTerm", { term: term.term }),
            () => void speak(term.term, conversation.languages.target, { interrupt: true }),
          );
          item.append(use, listen);
          terms.append(item);
        }
        bubble.append(terms);
      }
      log.append(bubble);
    }
    if (busy) {
      log.append(el("p", "chat__typing", t("chat.typing")));
    }
    window.scrollTo({ top: document.body.scrollHeight });
  }

  async function request(): Promise<void> {
    failed = false;
    busy = true;
    sendButton.disabled = true;
    status.hidden = true;
    render();
    try {
      messages.push(await askHelp(conversation, messages, getMessages(), signal));
    } catch {
      if (signal.aborted) {
        return;
      }
      failed = true;
    }
    busy = false;
    sendButton.disabled = false;
    render();
    if (failed) {
      status.hidden = false;
      status.textContent = t("chat.noReply");
      const again = button("button button--secondary", () => void request());
      again.textContent = t("common.retry");
      status.append(again);
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = field.value.trim();
    if (!text || busy) {
      field.focus();
      return;
    }
    field.value = "";
    messages.push({ role: "user", text });
    void request();
    field.focus();
  });

  render();
  return { element: pane, focus: () => field.focus(), scroll: render };
}

function renderChat(
  root: HTMLElement,
  { scenario, topic, source }: { scenario?: Scenario; topic?: string; source?: ChatSource },
  onBack: () => void,
): void {
  const conversation: Conversation = newConversation({
    languages: activeCourse(),
    scenario,
    topic,
    source,
    level: chatLevel,
  });
  const language = languageName(conversation.languages.target);
  const messages: ChatMessage[] = [];
  const shownTranslations = new Set<number>();
  const controller = new AbortController();
  let busy = false;
  let listening: Listening | null = null;
  let ended = false;
  let failed: (() => void) | null = null;
  // Correzione dell'ultimo messaggio in corso: si aspetta prima di chiedere altro a Ollama, così
  // non ci sono mai due richieste insieme (modello da 12 B, memoria al limite).
  let checking: Promise<void> = Promise.resolve();

  const screen = el("div", "chat");
  const bar = el("div", "menu__bar");
  const back = iconButton("arrow-left", t("common.back"), () => {
    leave();
    renderChatHome(root, onBack);
  });
  const wordsButton = button("button button--secondary chat__words-button", () => void showWords());
  wordsButton.textContent = t("chat.newWords");
  bar.append(
    back,
    el("h1", "menu__mode-title", conversation.title),
    el("span", "chat__level", conversation.level),
    wordsButton,
  );

  const log = el("div", "chat__log");
  log.setAttribute("aria-live", "polite");
  const status = el("p", "chat__status");
  status.hidden = true;
  const wordsPanel = el("section", "chat__panel");
  wordsPanel.hidden = true;

  const form = el("form", "chat__form");
  const field = el("input", "chat__input");
  field.type = "text";
  field.placeholder = t("chat.writeIn", { language });
  field.lang = conversation.languages.target;
  field.autocomplete = "off";
  field.autocapitalize = "sentences";
  field.setAttribute("aria-label", t("chat.message"));
  const micButton = iconButton("mic", t("speaking.speak"), () => void listen());
  micButton.classList.add("chat__mic");
  micButton.hidden = !(isRecognitionAvailable() && window.isSecureContext);
  const sendButton = el("button", "chat__send");
  sendButton.type = "submit";
  sendButton.innerHTML = icon("send", 22);
  sendButton.setAttribute("aria-label", t("chat.send"));
  form.append(field, micButton, sendButton);

  const dock = el("div", "quiz__dock chat__dock");
  dock.append(status, wordsPanel, form);
  const chatPane = el("div", "chat__pane");
  chatPane.append(log, dock);

  // Aiuto: seconda chat nella lingua di partenza, a parte. Le sue domande non entrano mai in `messages`.
  const help = createHelpPane({
    conversation,
    getMessages: () => messages,
    signal: controller.signal,
    onInsert: (term) => {
      field.value = field.value ? `${field.value.trimEnd()} ${term}` : term;
      const radio = tabs.querySelector<HTMLInputElement>('input[value="chat"]');
      if (radio) {
        radio.checked = true;
      }
      showTab("chat");
      field.focus();
    },
  });
  help.element.hidden = true;

  function showTab(tab: string): void {
    chatPane.hidden = tab !== "chat";
    help.element.hidden = tab !== "help";
    textPane.hidden = tab !== "text";
    wordsButton.hidden = tab !== "chat";
    if (tab === "help") {
      help.focus();
    }
    window.scrollTo({ top: document.body.scrollHeight });
  }

  // Scheda "Testo": il testo di partenza, da rileggere senza uscire dalla conversazione.
  const textPane = el("div", "chat__pane chat__text");
  textPane.hidden = true;
  if (conversation.source) {
    if (conversation.source.truncated) {
      textPane.append(el("p", "chat__source-note", t("chat.textTruncated")));
    }
    for (const paragraph of conversation.source.text.split(/\n{2,}/)) {
      textPane.append(el("p", "chat__text-paragraph", paragraph));
    }
  }

  const saveButton = iconButton("download", t("chat.download"), () => {
    const now = new Date();
    const { day, time } = formatStamp(now);
    downloadText(
      `chat-${slugify(language)}-${slugify(conversation.title)}-${day}-${time.replace(":", "")}.txt`,
      conversationToText(conversation, messages, now),
    );
    showStatus(t("chat.downloaded"));
  });
  saveButton.disabled = true;

  const tabs = el("div", "chat__tabs");
  tabs.append(
    segmented(
      "Chat",
      "chat-tab",
      [
        { value: "chat", label: t("chat.tabChat") },
        { value: "help", label: t("chat.tabHelp") },
        ...(conversation.source ? [{ value: "text", label: t("chat.tabText") }] : []),
      ],
      "chat",
      showTab,
    ),
    saveButton,
  );

  screen.append(bar, tabs, chatPane, help.element, textPane);
  root.replaceChildren(screen);
  window.scrollTo(0, 0);

  function leave(): void {
    ended = true;
    controller.abort();
    listening?.stop();
    listening = null;
    releaseMic();
    stopSpeech();
  }

  function setBusy(value: boolean): void {
    busy = value;
    sendButton.disabled = value;
    status.hidden = !value && !failed;
  }

  function showStatus(text: string, retry?: () => void): void {
    status.hidden = false;
    status.textContent = text;
    if (retry) {
      const again = button("button button--secondary", retry);
      again.textContent = t("common.retry");
      status.append(again);
    }
  }

  function render(): void {
    // Una conversazione senza messaggi dell'utente non vale un file.
    saveButton.disabled = !messages.some((message) => message.role === "user");
    log.replaceChildren();
    messages.forEach((message, index) => {
      const bubble = el("div", `chat__msg chat__msg--${message.role}`);
      bubble.append(el("p", "chat__text", message.text));

      if (message.role === "assistant") {
        const actions = el("div", "chat__actions");
        const listen = button(
          "chat__action",
          () => void speak(message.text, conversation.languages.target, { interrupt: true }),
        );
        setIconLabel(listen, "volume-2", t("quiz.listen"), { size: 18 });
        const translate = button("chat__action", () => void toggleTranslation(index));
        translate.textContent = t(
          shownTranslations.has(index) ? "chat.hideTranslation" : "chat.translate",
        );
        actions.append(listen, translate);
        bubble.append(actions);
        if (shownTranslations.has(index) && message.translation) {
          bubble.append(el("p", "chat__translation", message.translation));
        }
      } else if (message.correction) {
        const box = el("div", "chat__correction");
        box.innerHTML = `<p class="chat__correction-head">${icon("circle-alert", 18)}<span>${escapeHtml(t("chat.better"))}</span></p><p class="chat__correction-text">${escapeHtml(message.correction)}</p>`;
        bubble.append(box);
      }
      log.append(bubble);
    });
    if (busy) {
      log.append(el("p", "chat__typing", t("chat.typing")));
    }
    bubbleScroll();
  }

  function bubbleScroll(): void {
    window.scrollTo({ top: document.body.scrollHeight });
  }

  async function toggleTranslation(index: number): Promise<void> {
    const message = messages[index];
    if (!message) {
      return;
    }
    if (shownTranslations.has(index)) {
      shownTranslations.delete(index);
      render();
      return;
    }
    if (!message.translation) {
      showStatus(t("chat.translating"));
      try {
        message.translation = await translate(
          message.text,
          conversation.languages,
          controller.signal,
        );
      } catch {
        if (!ended) {
          showStatus(t("chat.translationFailed"));
        }
        return;
      }
      status.hidden = true;
    }
    shownTranslations.add(index);
    render();
  }

  // Chiede il turno successivo a Ollama (il primo messaggio o la risposta all'utente).
  async function requestTurn(): Promise<void> {
    failed = null;
    setBusy(true);
    status.hidden = true;
    render();
    const last = messages[messages.length - 1];
    await checking;
    if (ended) {
      return;
    }
    try {
      const reply = await nextReply(conversation, messages, controller.signal);
      if (ended) {
        return;
      }
      messages.push({ role: "assistant", text: reply });
      setBusy(false);
      render();
      if (readAloud) {
        void speak(reply, conversation.languages.target, { interrupt: true });
      }
      // La correzione parte solo dopo la risposta, che non aspetta lei né fallisce con lei.
      if (last?.role === "user" && !last.checked) {
        last.checked = true;
        checking = checkSentence(conversation, last.text, controller.signal)
          .then((correction) => {
            if (correction && !ended) {
              last.correction = correction;
              render();
            }
          })
          .catch(() => {});
      }
    } catch {
      if (ended) {
        return;
      }
      failed = () => void requestTurn();
      setBusy(false);
      render();
      showStatus(t("chat.noReply"), failed);
    }
  }

  async function listen(): Promise<void> {
    if (listening) {
      listening.stop();
      return;
    }
    const session = startListening(conversation.languages.target);
    listening = session;
    micButton.classList.add("is-listening");
    micButton.setAttribute("aria-label", t("speaking.listening"));
    try {
      const [heard] = await session.result;
      if (heard && !ended) {
        field.value = heard;
      }
    } catch (error) {
      if (!ended) {
        showStatus(error instanceof Error ? error.message : t("recognition.failed"));
      }
    } finally {
      listening = null;
      micButton.classList.remove("is-listening");
      micButton.setAttribute("aria-label", t("speaking.speak"));
      if (!ended) {
        field.focus();
      }
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = field.value.trim();
    if (!text || busy) {
      // Il campo resta in focus per non chiudere la tastiera virtuale.
      field.focus();
      return;
    }
    field.value = "";
    stopSpeech();
    wordsPanel.hidden = true;
    messages.push({ role: "user", text });
    void requestTurn();
    field.focus();
  });

  async function showWords(): Promise<void> {
    if (!wordsPanel.hidden) {
      wordsPanel.hidden = true;
      return;
    }
    wordsPanel.hidden = false;
    wordsPanel.replaceChildren(el("p", "chat__panel-note", t("chat.searchingWords")));
    let words: ChatWord[];
    try {
      words = (await extractNewWords(conversation, messages, controller.signal)).filter(
        (word) => !isKnown(word.target),
      );
    } catch {
      if (!ended) {
        wordsPanel.replaceChildren(el("p", "chat__panel-note", t("chat.noReply")));
      }
      return;
    }
    if (ended) {
      return;
    }
    if (words.length === 0) {
      wordsPanel.replaceChildren(el("p", "chat__panel-note", t("chat.noNewWords")));
      return;
    }
    const checks: { input: HTMLInputElement; word: ChatWord }[] = [];
    const list = el("ul", "chat__words");
    for (const word of words) {
      const label = el("label", "chat__word");
      const input = el("input");
      input.type = "checkbox";
      input.checked = true;
      checks.push({ input, word });
      label.append(input, el("span", undefined, `${word.target} — ${word.source}`));
      const item = el("li");
      item.append(label);
      list.append(item);
    }
    const save = button("button button--primary", () => {
      const added = saveChatWords(
        checks.filter((c) => c.input.checked).map((c) => c.word),
        courseOf(conversation.languages),
      );
      knownWords = null;
      wordsPanel.replaceChildren(
        el(
          "p",
          "chat__panel-note",
          added > 0
            ? tn("chat.saved", added, { collection: t("menu.fromChat") })
            : t("chat.noneSaved"),
        ),
      );
    });
    save.textContent = t("chat.saveSelected");
    wordsPanel.replaceChildren(list, save);
  }

  void requestTurn();
}
