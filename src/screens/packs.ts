// "Pacchetti": i contenuti inclusi nell'app, quelli importati sul dispositivo e quelli
// scaricabili (`packs/available.json`), con l'import di un file `.zip`.

import { loadedPacks, type LoadedPack } from "../game/catalog";
import { reloadContent } from "../game/content";
import { downloadBlob } from "../game/download";
import { deletePack, isStoreAvailable, listStored, type StoredPack } from "../game/pack-store";
import { icon, type IconName } from "./icons";
import { renderCreate } from "./create";
import { button, check, el, languages, report, store, type Candidate } from "./pack-report";
import { compareText, formatDate, formatNumber, t } from "../i18n";

interface AvailablePack {
  id: string;
  title: string;
  version: string;
  sourceLang: string;
  targetLang: string;
  file: string;
  size: number;
}

function iconButton(name: IconName, label: string, onClick: () => void): HTMLButtonElement {
  const element = button("icon-button", "", onClick);
  element.innerHTML = icon(name);
  element.setAttribute("aria-label", label);
  return element;
}

function section(title: string, ...children: HTMLElement[]): HTMLElement {
  const wrapper = el("section", "menu__section");
  wrapper.append(el("h2", "section-title", title), ...children);
  return wrapper;
}

const sizeLabel = (bytes: number): string =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${formatNumber(bytes / 1024 / 1024, { maximumFractionDigits: 1 })} MB`;

function packRow(title: string, meta: string, ...actions: HTMLElement[]): HTMLLIElement {
  const item = el("li");
  const row = el("div", "pack-row");
  const text = el("span", "list-item__text list-item__text--stacked");
  text.append(el("span", undefined, title), el("span", "list-item__meta", meta));
  row.append(text, ...actions);
  item.append(row);
  return item;
}

async function fetchAvailable(): Promise<AvailablePack[]> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}packs/available.json`);
    return response.ok ? ((await response.json()) as AvailablePack[]) : [];
  } catch {
    return [];
  }
}

// Eliminazione con conferma nella riga stessa.
function importedRow(pack: StoredPack, valid: boolean, onDelete: () => void): HTMLLIElement {
  const meta = [
    languages(pack.sourceLang, pack.targetLang),
    `v${pack.version}`,
    sizeLabel(pack.size),
    formatDate(pack.importedAt),
    ...(valid ? [] : [t("packs.invalid")]),
  ].join(" · ");
  const confirm = el("div", "pack-confirm");
  confirm.hidden = true;
  const ask = iconButton("trash", t("packs.deleteLabel", { title: pack.title }), () => {
    confirm.hidden = !confirm.hidden;
  });
  const row = packRow(
    pack.title,
    meta,
    iconButton("download", t("packs.exportLabel", { title: pack.title }), () =>
      downloadBlob(
        `${pack.id}-${pack.version}.zip`,
        new Blob([pack.zip], { type: "application/zip" }),
      ),
    ),
    ask,
  );
  confirm.append(
    el("p", undefined, t("packs.confirmDelete")),
    button("button button--primary", t("packs.delete"), onDelete),
    button("button button--secondary", t("common.cancel"), () => (confirm.hidden = true)),
  );
  row.append(confirm);
  return row;
}

async function storageNote(): Promise<HTMLElement> {
  const note = el("div", "pack-note");
  const persisted = await navigator.storage?.persisted?.().catch(() => false);
  const usage = (await navigator.storage?.estimate?.().catch(() => undefined))?.usage;
  const parts = [
    t(persisted ? "packs.persisted" : "packs.notPersisted"),
    ...(usage ? [t("packs.usage", { size: sizeLabel(usage) })] : []),
  ];
  note.append(el("p", undefined, parts.join(" ")));
  // `standalone` esiste solo su iOS: false = aperta in Safari e non dalla Home.
  if ((navigator as { standalone?: boolean }).standalone === false) {
    note.append(el("p", undefined, t("packs.iosHint")));
  }
  return note;
}

function createEntry(onClick: () => void): HTMLUListElement {
  const list = el("ul", "list-group");
  const item = el("li");
  const row = button("list-item", "", onClick);
  const text = el("span", "list-item__text list-item__text--stacked");
  text.append(
    el("span", undefined, t("create.title")),
    el("span", "list-item__meta", t("create.entryDesc")),
  );
  const lead = el("span", "list-item__lead");
  lead.innerHTML = icon("sparkles");
  const chevron = el("span", "chevron");
  chevron.innerHTML = icon("chevron-right");
  row.append(lead, text, chevron);
  item.append(row);
  list.append(item);
  return list;
}

export function renderPacks(root: HTMLElement, onBack: () => void): void {
  const back = (): void => renderPacks(root, onBack);
  const page = el("div", "menu");
  const bar = el("div", "menu__bar");
  bar.append(
    iconButton("arrow-left", t("common.back"), onBack),
    el("h1", "menu__mode-title", t("packs.title")),
  );

  const status = el("p", "menu__notice");
  status.setAttribute("role", "status");
  status.hidden = true;
  const show = (text: string, ok: boolean): void => {
    status.textContent = text;
    status.classList.toggle("menu__notice--ok", ok);
    status.hidden = false;
  };

  const reportArea = el("div");
  const content = el("div");
  const input = el("input");
  input.type = "file";
  input.accept = ".zip,application/zip";
  input.hidden = true;

  // Un import o un'eliminazione alla volta.
  let busy = false;
  const guard = async (action: () => Promise<void>): Promise<void> => {
    if (busy) {
      return;
    }
    busy = true;
    status.hidden = true;
    try {
      await action();
    } catch (error) {
      console.error(error);
      show(t("packs.failed"), false);
    } finally {
      busy = false;
    }
  };

  const save = async (candidate: Candidate): Promise<void> => {
    await store(candidate);
    reportArea.replaceChildren();
    if (candidate.result.ok) {
      show(t("packs.imported", { title: candidate.result.pack.title }), true);
    }
    await refresh();
  };

  const review = async (candidate: Candidate): Promise<void> => {
    reportArea.replaceChildren(
      report(
        candidate,
        await listStored(),
        () => void guard(() => save(candidate)),
        () => reportArea.replaceChildren(),
      ),
    );
    reportArea.scrollIntoView({ block: "nearest" });
  };

  input.addEventListener("change", () => {
    const file = input.files?.[0];
    // Così si può riscegliere lo stesso file.
    const chosen = file ? file.arrayBuffer() : undefined;
    input.value = "";
    if (file && chosen) {
      void guard(async () => review(check(await chosen, file.name)));
    }
  });

  // Un pacchetto disponibile senza errori né avvisi si installa con un tocco.
  const install = async (available: AvailablePack): Promise<void> => {
    const response = await fetch(`${import.meta.env.BASE_URL}packs/${available.file}`);
    if (!response.ok) {
      show(t("packs.downloadFailed"), false);
      return;
    }
    const candidate = check(await response.arrayBuffer(), available.file);
    if (candidate.result.ok && candidate.result.warnings.length === 0) {
      await save(candidate);
    } else {
      await review(candidate);
    }
  };

  const refresh = async (): Promise<void> => {
    const [stored, available] = await Promise.all([listStored(), fetchAvailable()]);
    const loaded: LoadedPack[] = loadedPacks();
    const sections: HTMLElement[] = [];

    const builtin = el("ul", "list-group");
    for (const { manifest } of loaded.filter((pack) => !pack.imported)) {
      builtin.append(
        packRow(
          manifest.title,
          `${languages(manifest.sourceLang, manifest.targetLang)} · v${manifest.version}`,
        ),
      );
    }

    const imported = el("ul", "list-group");
    for (const pack of stored.sort((a, b) => compareText(a.title, b.title))) {
      const valid = loaded.some((p) => p.imported && p.manifest.id === pack.id);
      imported.append(
        importedRow(
          pack,
          valid,
          () =>
            void guard(async () => {
              await deletePack(pack.id);
              await reloadContent();
              show(t("packs.deleted", { title: pack.title }), true);
              await refresh();
            }),
        ),
      );
    }

    const offered = el("ul", "list-group");
    for (const pack of available) {
      const current = stored.find((candidate) => candidate.id === pack.id);
      const newer =
        current && pack.version.localeCompare(current.version, "en", { numeric: true }) > 0;
      if (current && !newer) {
        continue;
      }
      const action = button(
        "pill-button pack-row__action",
        t(current ? "packs.update" : "packs.install"),
        () => void guard(() => install(pack)),
      );
      action.disabled = !isStoreAvailable();
      offered.append(
        packRow(
          pack.title,
          `${languages(pack.sourceLang, pack.targetLang)} · v${pack.version} · ${sizeLabel(pack.size)}`,
          action,
        ),
      );
    }

    if (offered.childElementCount > 0) {
      sections.push(section(t("packs.available"), offered));
    }
    const importButton = button("button button--primary pack-import", t("packs.importZip"), () =>
      input.click(),
    );
    importButton.disabled = !isStoreAvailable();
    sections.push(
      section(
        t("create.section"),
        createEntry(() => renderCreate(root, back)),
      ),
      section(
        t("packs.importedSection"),
        ...(stored.length > 0 ? [imported] : [el("p", "list-item__meta", t("packs.none"))]),
        importButton,
      ),
      section(t("packs.builtin"), builtin),
      await storageNote(),
    );
    content.replaceChildren(...sections);
  };

  page.append(bar, status, reportArea, content, input);
  if (!isStoreAvailable()) {
    show(t("packs.noStore"), false);
  }
  root.replaceChildren(page);
  window.scrollTo(0, 0);
  void guard(refresh);
}
