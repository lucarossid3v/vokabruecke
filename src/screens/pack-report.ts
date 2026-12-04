// Controllo, report e salvataggio di un pacchetto: servono a "Pacchetti" e a "Crea con un'AI".

import { loadedPacks } from "../game/catalog";
import { reloadContent } from "../game/content";
import type { SectionType } from "../game/pack";
import { savePack, type StoredPack } from "../game/pack-store";
import { validatePack, type PackWarning, type Validation } from "../game/pack-validate";
import { readPackZip, releasePack } from "../game/pack-zip";
import { t, tn } from "../i18n";

export function el<K extends keyof HTMLElementTagNameMap>(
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

export function button(className: string, label: string, onClick: () => void): HTMLButtonElement {
  const element = el("button", className, label);
  element.type = "button";
  element.addEventListener("click", onClick);
  return element;
}

export const languages = (source: string, target: string): string =>
  `${source.toUpperCase()} → ${target.toUpperCase()}`;

// Uno zip letto e controllato, pronto per essere salvato.
export interface Candidate {
  zip: ArrayBuffer;
  result: Validation;
}

export function check(zip: ArrayBuffer, name: string): Candidate {
  const read = readPackZip(new Uint8Array(zip), name);
  if (!read.ok) {
    return { zip, result: { ok: false, errors: [read.error] } };
  }
  const result = validatePack(read.pack);
  releasePack(read.pack);
  if (result.ok && loadedPacks().some((p) => !p.imported && p.manifest.id === result.pack.id)) {
    const error = t("packs.builtinId", { id: result.pack.id });
    return { zip, result: { ok: false, errors: [error] } };
  }
  return { zip, result };
}

export async function store({ zip, result }: Candidate): Promise<void> {
  if (!result.ok) {
    return;
  }
  const { id, title, version, sourceLang, targetLang } = result.pack;
  // Chiede al browser di non sgomberare l'archivio; il rifiuto non è un errore.
  await navigator.storage?.persist?.().catch(() => false);
  await savePack({
    id,
    title,
    version,
    sourceLang,
    targetLang,
    importedAt: Date.now(),
    size: zip.byteLength,
    zip,
  });
  await reloadContent();
}

function warningList(warnings: PackWarning[]): HTMLElement[] {
  const byFile = new Map<string, string[]>();
  for (const { file, message } of warnings) {
    byFile.set(file, [...(byFile.get(file) ?? []), message]);
  }
  return [...byFile].map(([file, messages]) => {
    const details = el("details", "pack-report__file");
    const list = el("ul");
    list.append(...messages.map((message) => el("li", undefined, message)));
    details.append(el("summary", undefined, `${file} (${messages.length})`), list);
    return details;
  });
}

// Esito del controllo, con "Importa" se non ci sono errori.
export function report(
  candidate: Candidate,
  stored: StoredPack[],
  onConfirm: () => void,
  onCancel: () => void,
): HTMLElement {
  const { result } = candidate;
  const box = el("div", "pack-report");
  box.setAttribute("role", "status");
  const cancel = button(
    "button button--secondary",
    t(result.ok ? "common.cancel" : "common.close"),
    onCancel,
  );
  if (!result.ok) {
    const list = el("ul", "pack-report__errors");
    list.append(...result.errors.map((error) => el("li", undefined, error)));
    box.append(el("h3", "pack-report__title", t("packs.notImportable")), list, cancel);
    return box;
  }

  const { pack, warnings, counts } = result;
  const summary = Object.entries(counts)
    .map(([type, count]) => tn(`packs.count.${type as SectionType}`, count))
    .join(", ");
  box.append(
    el("h3", "pack-report__title", pack.title),
    el(
      "p",
      "list-item__meta",
      `${languages(pack.sourceLang, pack.targetLang)} · ${t("packs.version", { version: pack.version })} · ${pack.license}`,
    ),
    el("p", undefined, summary),
  );
  if (warnings.length > 0) {
    box.append(
      el("p", "pack-report__warning", tn("packs.warnings", warnings.length)),
      ...warningList(warnings),
    );
  }
  const previous = stored.find((candidate) => candidate.id === pack.id);
  const confirm = button(
    "button button--primary",
    previous ? t("packs.replace", { from: previous.version, to: pack.version }) : t("packs.import"),
    onConfirm,
  );
  box.append(confirm, cancel);
  return box;
}
