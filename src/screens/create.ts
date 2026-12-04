// "Crea con un'AI": si sceglie cosa serve, si copia il prompt in una AI qualsiasi e si
// incolla la risposta, che diventa una raccolta del pacchetto personale del corso.

import { copyText } from "../game/clipboard";
import { activeCourse, courseKey, courseOf, setActiveCourse } from "../game/course";
import { languageLabel } from "../game/languages";
import { addCollection, cleanPasted, personalPackId } from "../game/pack-builder";
import { isStoreAvailable, listStored } from "../game/pack-store";
import { languageName } from "../game/profiles";
import { buildPrompt, promptsFor, type PromptId } from "../game/prompts";
import { t } from "../i18n";
import { segmented } from "./controls";
import { icon } from "./icons";
import { button, check, el, report, store, type Candidate } from "./pack-report";

const LANGUAGES = ["de", "en", "es", "fr", "it"];
const LEVELS = ["A0", "A1", "A2", "B1"];
const OTHER = "other";

// Restano finché la pagina è aperta: si va e si torna dall'app dell'AI.
const draft = {
  source: "",
  target: "",
  prompt: "words" as PromptId,
  level: "A1",
  topic: "",
  count: 30,
  name: "",
  text: "",
};

function canonical(code: string): string | null {
  try {
    return /^[a-z]{2,3}(-|$)/i.test(code.trim())
      ? (Intl.getCanonicalLocales(code.trim())[0] ?? null)
      : null;
  } catch {
    return null;
  }
}

function field(label: string, control: HTMLElement): HTMLLabelElement {
  const wrapper = el("label", "create__field", label);
  wrapper.append(control);
  return wrapper;
}

function select(
  options: { value: string; label: string }[],
  current: string,
  onChange: (value: string) => void,
): HTMLSelectElement {
  const element = el("select", "create__control");
  element.append(...options.map(({ value, label }) => new Option(label, value)));
  element.value = current;
  element.addEventListener("change", () => onChange(element.value));
  return element;
}

function input(value: string, onInput: (value: string) => void): HTMLInputElement {
  const element = el("input", "create__control");
  element.value = value;
  element.addEventListener("input", () => onInput(element.value));
  return element;
}

function section(title: string, ...children: HTMLElement[]): HTMLElement {
  const wrapper = el("section", "menu__section");
  const form = el("div", "create__form");
  form.append(...children);
  wrapper.append(el("h2", "section-title", title), form);
  return wrapper;
}

// Selettore di una lingua: quelle con un profilo, o un codice scritto a mano.
function languagePicker(
  label: string,
  current: string,
  onChange: (code: string) => void,
): HTMLElement[] {
  const known = LANGUAGES.includes(current);
  const code = input(known ? "" : current, onChange);
  code.autocapitalize = "none";
  code.spellcheck = false;
  const codeField = field(t("create.languageCode"), code);
  codeField.hidden = known;
  const picker = select(
    [
      ...LANGUAGES.map((value) => ({ value, label: languageName(value) })),
      { value: OTHER, label: t("create.otherLanguage") },
    ],
    known ? current : OTHER,
    (value) => {
      codeField.hidden = value !== OTHER;
      onChange(value === OTHER ? code.value : value);
    },
  );
  return [field(label, picker), codeField];
}

export function renderCreate(root: HTMLElement, onBack: () => void): void {
  if (!draft.source) {
    const course = activeCourse();
    draft.source = course.source;
    draft.target = course.target;
  }

  const page = el("div", "menu");
  const back = button("icon-button", "", onBack);
  back.innerHTML = icon("arrow-left", 24);
  back.setAttribute("aria-label", t("common.back"));
  const bar = el("div", "menu__bar");
  bar.append(back, el("h1", "menu__mode-title", t("create.title")));

  const notice = (): [HTMLElement, (text: string, ok: boolean) => void] => {
    const element = el("p", "menu__notice");
    element.setAttribute("role", "status");
    element.hidden = true;
    return [
      element,
      (text, ok) => {
        element.textContent = text;
        element.classList.toggle("menu__notice--ok", ok);
        element.hidden = text === "";
      },
    ];
  };
  const [copyStatus, showCopy] = notice();
  const [pasteStatus, showPaste] = notice();

  // Prompt
  const preview = el("textarea", "create__control");
  preview.readOnly = true;
  preview.setAttribute("aria-label", t("create.prompt"));
  const copy = button("button button--primary", t("create.copy"), () => {
    void copyText(preview.value).then((done) =>
      showCopy(t(done ? "create.copied" : "create.copyFailed"), done),
    );
  });
  const checklist = el("p", "create__note");
  const reportArea = el("div");

  // Parametri
  const type = select([], "", (value) => {
    draft.prompt = value as PromptId;
    update();
  });
  const levelField = el("div", "create__field", t("create.level"));
  const level = segmented(
    t("create.level"),
    "create-level",
    LEVELS.map((value) => ({ value, label: value })),
    draft.level,
    (value) => {
      draft.level = value;
      update();
    },
  );
  levelField.append(level);
  const count = input(String(draft.count), (value) => {
    draft.count = Math.max(1, Math.round(Number(value)) || 30);
    update();
  });
  count.type = "number";
  count.min = "1";
  count.inputMode = "numeric";
  const countField = field(t("create.count"), count);

  // Aggiorna prompt e checklist, e annulla un report non più valido.
  function update(): void {
    const source = canonical(draft.source);
    const target = canonical(draft.target);
    const prompts = promptsFor(target ?? "");
    if (!prompts.includes(draft.prompt)) {
      draft.prompt = "words";
    }
    type.replaceChildren(...prompts.map((value) => new Option(t(`create.types.${value}`), value)));
    type.value = draft.prompt;
    levelField.hidden = draft.prompt === "sentences-easy";
    countField.hidden = draft.prompt === "reference";
    preview.value = source && target ? buildPrompt(draft.prompt, { ...draft, source, target }) : "";
    copy.disabled = !preview.value;
    showCopy(preview.value ? "" : t("create.invalidCode"), false);
    checklist.textContent = `${t("create.review")} ${t(`create.checklist.${draft.prompt}`)}`;
    reportArea.replaceChildren();
  }

  const topic = input(draft.topic, (value) => {
    draft.topic = value;
    update();
  });
  topic.placeholder = t("create.topicHint");

  const name = input(draft.name, (value) => {
    draft.name = value;
    reportArea.replaceChildren();
  });
  name.placeholder = t("create.nameHint");
  const pasted = el("textarea", "create__control");
  pasted.value = draft.text;
  pasted.spellcheck = false;
  pasted.addEventListener("input", () => {
    draft.text = pasted.value;
    reportArea.replaceChildren();
  });

  // Un controllo o un import alla volta.
  let busy = false;
  const guard = async (action: () => Promise<void>): Promise<void> => {
    if (busy) {
      return;
    }
    busy = true;
    showPaste("", true);
    try {
      await action();
    } catch (error) {
      console.error(error);
      showPaste(t("packs.failed"), false);
    } finally {
      busy = false;
    }
  };

  const save = async (candidate: Candidate, title: string): Promise<void> => {
    if (!candidate.result.ok) {
      return;
    }
    const { pack } = candidate.result;
    await store(candidate);
    reportArea.replaceChildren();
    const messages = [t("create.imported", { name: title, title: pack.title })];
    // La raccolta si deve vedere subito in home.
    const course = courseOf({ source: pack.sourceLang, target: pack.targetLang });
    if (courseKey(course) !== courseKey(activeCourse())) {
      setActiveCourse(course);
      const label = `${languageLabel(course.source)} → ${languageLabel(course.target)}`;
      messages.push(t("create.courseChanged", { course: label }));
    }
    draft.name = name.value = "";
    draft.text = pasted.value = "";
    showPaste(messages.join(" "), true);
  };

  const review = async (): Promise<void> => {
    reportArea.replaceChildren();
    const source = canonical(draft.source);
    const target = canonical(draft.target);
    const title = draft.name.trim() || draft.topic.trim();
    const text = cleanPasted(draft.text);
    if (!source || !target || !title || !text) {
      showPaste(
        t(
          !source || !target
            ? "create.invalidCode"
            : !title
              ? "create.needName"
              : "create.needText",
        ),
        false,
      );
      return;
    }
    const stored = await listStored();
    const id = personalPackId(source, target);
    const existing = stored.find((pack) => pack.id === id);
    const { zip, file } = addCollection(existing ? new Uint8Array(existing.zip) : null, {
      prompt: draft.prompt,
      title,
      text,
      source,
      target,
      packTitle: t("create.packTitle", {
        source: languageLabel(source),
        target: languageLabel(target),
      }),
      groupTitle: t("create.group"),
    });
    const candidate = check(zip.buffer, id);
    // Una raccolta vuota non deve entrare, né sostituirne una buona.
    if (candidate.result.ok) {
      const own = candidate.result.warnings.filter((warning) => warning.file === file);
      if (own.some(({ message }) => message === t("validation.noValidLines"))) {
        showPaste(t("create.noValidLines"), false);
        return;
      }
    }
    reportArea.replaceChildren(
      report(
        candidate,
        stored,
        () => void guard(() => save(candidate, title)),
        () => reportArea.replaceChildren(),
      ),
    );
    reportArea.scrollIntoView({ block: "nearest" });
  };

  const checkButton = button("button button--primary", t("create.check"), () => void guard(review));
  checkButton.disabled = !isStoreAvailable();

  page.append(
    bar,
    el("p", "create__intro", t("create.intro")),
    section(
      t("create.what"),
      ...languagePicker(t("create.sourceLanguage"), draft.source, (code) => {
        draft.source = code;
        update();
      }),
      ...languagePicker(t("create.targetLanguage"), draft.target, (code) => {
        draft.target = code;
        update();
      }),
      field(t("create.type"), type),
      levelField,
      field(t("create.topic"), topic),
      countField,
    ),
    section(t("create.prompt"), preview, copy, copyStatus),
    section(
      t("create.paste"),
      field(t("create.name"), name),
      field(t("create.pasteLabel"), pasted),
      checklist,
      checkButton,
      pasteStatus,
      reportArea,
    ),
  );
  if (!isStoreAvailable()) {
    showPaste(t("packs.noStore"), false);
  }
  update();
  root.replaceChildren(page);
  window.scrollTo(0, 0);
}
