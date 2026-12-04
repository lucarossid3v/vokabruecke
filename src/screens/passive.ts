import { shuffle } from "../game/engine";
import { loadPassive, passiveLists } from "../game/catalog";
import { languagesOf } from "../game/languages";
import { languageName } from "../game/profiles";
import { t, tn } from "../i18n";
import { stopSpeech, speak } from "../game/speech";
import { icon, setIconLabel, type IconName } from "./icons";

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

function iconButton(name: IconName, label: string, onClick: () => void): HTMLButtonElement {
  const element = button("icon-button", "", onClick);
  element.innerHTML = icon(name, 24);
  element.setAttribute("aria-label", label);
  return element;
}

function backButton(onClick: () => void): HTMLButtonElement {
  return iconButton("arrow-left", t("common.back"), onClick);
}

function bar(back: HTMLButtonElement, title: string): HTMLElement {
  const header = el("div", "menu__bar");
  header.append(back, el("h1", "menu__mode-title", title));
  return header;
}

function show(root: HTMLElement, content: HTMLElement): void {
  root.replaceChildren(content);
  window.scrollTo(0, 0);
}

// Pause tra una lettura e l'altra, in ms: dopo il tedesco, dopo l'italiano, a fine riga.
const PAUSE_AFTER_DE = 600;
const PAUSE_AFTER_IT = 600;
const PAUSE_BETWEEN_LINES = 1500;

// Righe selezionate per file: restano finché la pagina è aperta.
const selections = new Map<string, Set<number>>();
// "Solo tedesco": niente traduzione italiana; vale per tutti i file e resta finché la pagina è aperta.
let germanOnly = false;
// "Ascolto random": frasi in ordine casuale a ogni avvio; vale per tutti i file.
let randomOrder = false;

function switchItem(
  name: string,
  desc: string,
  checked: boolean,
  onChange: (on: boolean) => void,
): HTMLLIElement {
  const row = el("label", "switch-row");
  const text = el("span", "switch-row__text");
  text.append(el("span", "switch-row__name", name), el("span", "switch-row__desc", desc));
  const input = el("input", "switch");
  input.type = "checkbox";
  input.setAttribute("role", "switch");
  input.checked = checked;
  input.addEventListener("change", () => onChange(input.checked));
  row.append(text, input);
  const item = el("li");
  item.append(row);
  return item;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function renderPassiveList(root: HTMLElement, onBack: () => void): void {
  const page = el("div", "menu");
  page.append(bar(backButton(onBack), t("passive.title")));
  const list = el("ul", "list-group");
  for (const meta of passiveLists()) {
    const item = el("li");
    const row = button("list-item", "", () =>
      renderPassiveDoc(root, meta.id, () => renderPassiveList(root, onBack)),
    );
    const text = el("span", "list-item__text list-item__text--stacked");
    text.append(
      el("span", undefined, meta.name),
      el("span", "list-item__meta", tn("passive.count", meta.count)),
    );
    row.append(
      iconSpan("list-item__lead", "headphones"),
      text,
      iconSpan("chevron", "chevron-right"),
    );
    item.append(row);
    list.append(item);
  }
  page.append(list);
  show(root, page);
}

export function renderPassiveDoc(root: HTMLElement, id: string, onBack: () => void): void {
  const items = loadPassive(id) ?? [];
  // L'id dell'ascolto è `<pacchetto>:<file>`: da lì le lingue per la voce.
  const languages = languagesOf(id.slice(0, id.indexOf(":")));
  const meta = passiveLists().find((list) => list.id === id);
  const lines = items.flatMap((item) => (item.type === "line" ? [item] : []));
  const selected = selections.get(id) ?? new Set<number>();
  selections.set(id, selected);

  const page = el("div", "menu passive");

  // Lettore: ogni cambio di `ticket` annulla il ciclo in corso.
  let ticket = 0;
  let queue: number[] = [];
  let position = 0;
  let playing = false;
  let wakeLock: WakeLockSentinel | null = null;

  async function acquireWakeLock(): Promise<void> {
    try {
      wakeLock = (await navigator.wakeLock?.request("screen")) ?? null;
    } catch {
      wakeLock = null;
    }
  }

  function releaseWakeLock(): void {
    void wakeLock?.release().catch(() => undefined);
    wakeLock = null;
  }

  // Il blocco schermo toglie il wake lock: lo si richiede di nuovo al ritorno.
  function onVisibility(): void {
    if (document.visibilityState === "visible" && playing && !wakeLock) {
      void acquireWakeLock();
    }
  }
  document.addEventListener("visibilitychange", onVisibility);

  const rows: HTMLElement[] = [];
  const checkboxes: HTMLInputElement[] = [];

  const controls = el("div", "passive__controls");
  const playAll = button("button button--primary", "", () => start(lines.map((_, i) => i)));
  setIconLabel(playAll, "play", t("passive.playAll"));
  const playSelected = button("button button--secondary", "", () => start(sortedSelection()));
  const selectAll = button("pill-button", t("passive.selectAll"), () => setAll(true));
  const selectNone = button("pill-button", t("passive.selectNone"), () => setAll(false));
  const pills = el("div", "passive__pills");
  pills.append(selectAll, selectNone);
  const germanItem = switchItem(
    t("passive.only", { language: languageName(languages.target) }),
    t("passive.onlyDesc"),
    germanOnly,
    (on) => {
      germanOnly = on;
    },
  );
  const randomItem = switchItem(t("passive.random"), t("passive.randomDesc"), randomOrder, (on) => {
    randomOrder = on;
  });
  const options = el("ul", "list-group");
  options.append(germanItem, randomItem);
  controls.append(options, playAll, playSelected, pills);

  const list = el("ul", "list-group");
  // Ogni titolo ha una spunta che seleziona o toglie tutte le frasi della sua sezione.
  const sections: { input: HTMLInputElement; indexes: number[] }[] = [];
  let current: (typeof sections)[number] | undefined;
  let lineIndex = 0;
  for (const item of items) {
    const li = el("li");
    if (item.type === "heading") {
      const label = el("label", "passive__heading");
      const input = el("input", "passive__check");
      input.type = "checkbox";
      const section = { input, indexes: [] as number[] };
      input.addEventListener("change", () => toggleSection(section));
      sections.push(section);
      current = section;
      const text = el("span", "passive__text");
      text.append(el("span", "passive__heading-text", item.text));
      if (item.sub) {
        text.append(el("span", "passive__it", item.sub));
      }
      label.append(input, text);
      li.append(label);
      list.append(li);
      continue;
    }
    const index = lineIndex++;
    current?.indexes.push(index);
    const label = el("label", "passive__row");
    const input = el("input", "passive__check");
    input.type = "checkbox";
    input.checked = selected.has(index);
    input.addEventListener("change", () => {
      if (input.checked) {
        selected.add(index);
      } else {
        selected.delete(index);
      }
      updateControls();
    });
    const text = el("span", "passive__text");
    text.append(el("span", "passive__de", item.target), el("span", "passive__it", item.source));
    label.append(input, text);
    li.append(label);
    list.append(li);
    rows[index] = label;
    checkboxes[index] = input;
  }

  // Un titolo senza frasi non ha nulla da selezionare: niente spunta.
  for (const section of sections) {
    if (section.indexes.length === 0) {
      section.input.remove();
    }
  }

  const counter = el("span", "passive__counter");
  const toggle = iconButton("pause", t("passive.pause"), () => togglePause());
  const player = el("div", "passive__player");
  player.hidden = true;
  const transport = el("div", "passive__transport");
  transport.append(
    iconButton("skip-back", t("passive.previous"), () => skip(-1)),
    toggle,
    iconButton("skip-forward", t("passive.next"), () => skip(1)),
    iconButton("square", t("passive.stop"), () => stop()),
  );
  player.append(counter, transport);

  function sortedSelection(): number[] {
    return [...selected].sort((a, b) => a - b);
  }

  function updateControls(): void {
    setIconLabel(playSelected, "play", t("passive.playSelected", { count: selected.size }));
    playSelected.disabled = selected.size === 0;
    playAll.disabled = lines.length === 0;
    for (const { input, indexes } of sections) {
      const count = indexes.filter((i) => selected.has(i)).length;
      input.checked = indexes.length > 0 && count === indexes.length;
      input.indeterminate = count > 0 && count < indexes.length;
    }
  }

  function toggleSection({ indexes }: (typeof sections)[number]): void {
    const all = indexes.every((i) => selected.has(i));
    for (const i of indexes) {
      if (all) {
        selected.delete(i);
      } else {
        selected.add(i);
      }
      checkboxes[i].checked = !all;
    }
    updateControls();
  }

  function setAll(value: boolean): void {
    selected.clear();
    checkboxes.forEach((input, index) => {
      input.checked = value;
      if (value) {
        selected.add(index);
      }
    });
    updateControls();
  }

  function highlight(index: number | undefined): void {
    rows.forEach((row, i) => row.classList.toggle("passive__row--current", i === index));
    if (index !== undefined) {
      rows[index]?.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }

  function renderPlayer(): void {
    player.hidden = queue.length === 0;
    page.classList.toggle("passive--playing", queue.length > 0);
    counter.textContent = `${Math.min(position + 1, queue.length)} / ${queue.length}`;
    toggle.innerHTML = icon(playing ? "pause" : "play", 24);
    toggle.setAttribute("aria-label", t(playing ? "passive.pause" : "passive.resume"));
  }

  // Legge la riga corrente (tedesco, italiano, tedesco) e passa alle successive.
  async function run(): Promise<void> {
    const mine = ++ticket;
    playing = true;
    renderPlayer();
    if (!wakeLock) {
      void acquireWakeLock();
    }
    while (position < queue.length && mine === ticket) {
      const line = lines[queue[position]];
      highlight(queue[position]);
      renderPlayer();
      const target = [line.target, languages.target] as const;
      const steps: (readonly [readonly [string, string], number])[] = germanOnly
        ? [[target, PAUSE_BETWEEN_LINES]]
        : [
            [target, PAUSE_AFTER_DE],
            [[line.source, languages.source], PAUSE_AFTER_IT],
            [target, PAUSE_BETWEEN_LINES],
          ];
      for (const [[text, lang], pause] of steps) {
        await speak(text, lang, { untilEnd: true });
        if (mine !== ticket) {
          return;
        }
        await sleep(pause);
        if (mine !== ticket) {
          return;
        }
      }
      position++;
    }
    if (mine === ticket) {
      stop();
    }
  }

  // Il primo suono parte dal tap: su iOS la voce parte solo da un gesto dell'utente.
  function start(indexes: number[]): void {
    if (indexes.length === 0) {
      return;
    }
    stopSpeech();
    queue = randomOrder ? shuffle(indexes) : indexes;
    position = 0;
    void run();
  }

  function togglePause(): void {
    if (playing) {
      ticket++;
      playing = false;
      stopSpeech();
      releaseWakeLock();
      renderPlayer();
    } else {
      void run();
    }
  }

  function skip(step: number): void {
    const next = position + step;
    if (next < 0 || next >= queue.length) {
      return;
    }
    stopSpeech();
    position = next;
    void run();
  }

  function stop(): void {
    ticket++;
    playing = false;
    queue = [];
    position = 0;
    stopSpeech();
    releaseWakeLock();
    highlight(undefined);
    renderPlayer();
  }

  function leave(): void {
    ticket++;
    playing = false;
    stopSpeech();
    releaseWakeLock();
    document.removeEventListener("visibilitychange", onVisibility);
    onBack();
  }

  page.append(bar(backButton(leave), meta?.name ?? t("passive.title")), controls, list, player);
  updateControls();
  show(root, page);
}
