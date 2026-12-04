import { legacyCollection } from "../game/catalog";
import { downloadText } from "../game/download";
import { exportProgress, importProgress } from "../game/progress";
import { applyTheme, getTheme, setTheme, type Theme } from "../game/theme";
import {
  applyLocale,
  getLocalePreference,
  LOCALES,
  setLocalePreference,
  t,
  tn,
  type LocalePreference,
} from "../i18n";
import { segmented } from "./controls";
import { icon, type IconName } from "./icons";

const THEMES: Theme[] = ["system", "light", "dark"];

const AUTHOR = {
  name: "Luca Rossi",
  email: "l.rossi.d3v@gmail.com",
  github: "https://github.com/lucarossid3v",
};

const SOURCE_URL = "https://github.com/lucarossid3v/vokabruecke";
const OLLAMA_GUIDE_URL = `${SOURCE_URL}#optional-local-voice-and-chat-with-ollama`;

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

function section(title: string, ...children: HTMLElement[]): HTMLElement {
  const wrapper = el("section", "menu__section");
  wrapper.append(el("h2", "section-title", title), ...children);
  return wrapper;
}

// Riga nome/valore; con `href` il valore è un link.
function infoRow(label: string, value: string, href?: string): HTMLElement {
  const item = el("li", "info-row");
  item.append(el("span", "info-row__label", label));
  if (href) {
    const link = el("a", "info-row__value info-row__link", value);
    link.href = href;
    if (href.startsWith("http")) {
      link.target = "_blank";
      link.rel = "noopener";
    }
    item.append(link);
  } else {
    item.append(el("span", "info-row__value", value));
  }
  return item;
}

function actionRow(label: string, name: IconName, onClick: () => void): HTMLLIElement {
  const item = el("li");
  const row = el("button", "list-item");
  row.type = "button";
  const lead = el("span", "list-item__lead");
  lead.innerHTML = icon(name);
  row.append(lead, el("span", "list-item__text", label));
  row.addEventListener("click", onClick);
  item.append(row);
  return item;
}

// Copia dei progressi di ripasso in un file JSON, e ritorno.
function progressSection(): HTMLElement {
  const status = el("p", "menu__notice");
  status.setAttribute("role", "status");
  status.hidden = true;
  const show = (text: string, ok: boolean): void => {
    status.textContent = text;
    status.classList.toggle("menu__notice--ok", ok);
    status.hidden = false;
  };

  const input = el("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.hidden = true;
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    const count = importProgress(await file.text(), legacyCollection);
    // Così si può riscegliere lo stesso file.
    input.value = "";
    if (count === null) {
      show(t("settings.unreadable"), false);
    } else {
      show(tn("settings.imported", count), true);
    }
  });

  const list = el("ul", "list-group");
  list.append(
    actionRow(t("settings.exportProgress"), "download", () => {
      const date = new Date().toISOString().slice(0, 10);
      downloadText(`${t("settings.progressFile")}-${date}.json`, exportProgress());
    }),
    actionRow(t("settings.importProgress"), "upload", () => input.click()),
  );
  return section(t("settings.progress"), list, input, status);
}

// Chat e voce Phonon ci sono solo in una copia installata in locale, con Ollama.
function localFeaturesSection(): HTMLElement {
  const note = el("div", "pack-note");
  note.append(el("p", undefined, t("settings.localFeaturesText")));
  const list = el("ul", "list-group");
  list.append(infoRow(t("settings.localFeaturesGuide"), "GitHub", OLLAMA_GUIDE_URL));
  return section(t("settings.localFeatures"), note, list);
}

export function renderSettings(root: HTMLElement, onBack: () => void): void {
  const page = el("div", "menu");

  const back = el("button", "icon-button");
  back.type = "button";
  back.innerHTML = icon("arrow-left", 24);
  back.setAttribute("aria-label", t("common.back"));
  back.addEventListener("click", onBack);
  const bar = el("div", "menu__bar");
  bar.append(back, el("h1", "menu__mode-title", t("settings.title")));

  const theme = segmented(
    t("settings.theme"),
    "theme",
    THEMES.map((value) => ({ value, label: t(`settings.${value}`) })),
    getTheme(),
    (value) => {
      setTheme(value as Theme);
      applyTheme();
    },
  );

  const language = segmented(
    t("settings.language"),
    "locale",
    [
      { value: "system", label: t("settings.system") },
      ...LOCALES.map(({ value, name }) => ({ value, label: name })),
    ],
    getLocalePreference(),
    (value) => {
      setLocalePreference(value as LocalePreference);
      applyLocale();
      // La schermata si ridisegna nella lingua scelta; le altre leggono i testi aprendosi.
      renderSettings(root, onBack);
    },
  );

  const info = el("ul", "list-group");
  info.append(
    infoRow(t("settings.version"), __APP_VERSION__),
    infoRow(t("settings.license"), "MIT"),
    infoRow(t("settings.author"), AUTHOR.name),
    infoRow("Email", AUTHOR.email, `mailto:${AUTHOR.email}`),
    infoRow("GitHub", "lucarossid3v", AUTHOR.github),
    infoRow(t("settings.sourceCode"), "GitHub", SOURCE_URL),
  );

  page.append(
    bar,
    section(t("settings.theme"), theme),
    section(t("settings.language"), language),
    progressSection(),
    localFeaturesSection(),
    section(t("settings.about"), info),
  );
  root.replaceChildren(page);
  window.scrollTo(0, 0);
}
