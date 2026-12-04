// Un pacchetto importato è uno `.zip`: `manifest.json` (alla radice o dentro un'unica cartella,
// come fa il "Comprimi" di Finder e File) e i file delle sezioni.

import { unzipSync } from "fflate";
import type { RawPack } from "./content-source";
import { t } from "../i18n";

export const MAX_ZIP_BYTES = 50 * 1024 * 1024;
const MAX_UNZIPPED_BYTES = 100 * 1024 * 1024;

export type ZipResult = { ok: true; pack: RawPack } | { ok: false; error: string };

// Le cartelle, i file nascosti e i metadati di macOS non fanno parte del pacchetto.
function isIgnored(path: string): boolean {
  return (
    path.endsWith("/") ||
    path.split("/").some((part) => (part.startsWith(".") && part !== "..") || part === "__MACOSX")
  );
}

function isUnsafe(path: string): boolean {
  return path.startsWith("/") || path.includes("\\") || path.split("/").includes("..");
}

// macOS scrive i nomi in UTF-8 senza dichiararlo, e allora si leggono un byte per carattere
// ("Ã¤" per "ä"); in più li scompone (NFD).
function fileName(name: string): string {
  const codes = Array.from(name, (char) => char.charCodeAt(0));
  if (codes.every((code) => code < 256)) {
    try {
      return new TextDecoder("utf-8", { fatal: true })
        .decode(Uint8Array.from(codes))
        .normalize("NFC");
    } catch {
      // Era già decodificato bene.
    }
  }
  return name.normalize("NFC");
}

function unzip(bytes: Uint8Array): Map<string, Uint8Array> | string {
  let total = 0;
  try {
    const entries = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        if (isIgnored(name)) {
          return false;
        }
        total += originalSize;
        if (total > MAX_UNZIPPED_BYTES) {
          throw new Error("too big");
        }
        return true;
      },
    });
    return new Map(Object.entries(entries).map(([name, data]) => [fileName(name), data]));
  } catch {
    return t(total > MAX_UNZIPPED_BYTES ? "validation.contentTooBig" : "validation.notZip");
  }
}

// I file dello zip coi percorsi relativi al manifest, o il messaggio d'errore.
export function openZip(bytes: Uint8Array): Map<string, Uint8Array> | string {
  if (bytes.byteLength > MAX_ZIP_BYTES) {
    return t("validation.zipTooBig");
  }
  const entries = unzip(bytes);
  if (typeof entries === "string") {
    return entries;
  }
  const names = [...entries.keys()];
  if (names.some(isUnsafe)) {
    return t("validation.unsafePaths");
  }
  if (entries.has("manifest.json")) {
    return entries;
  }
  const folder = `${names[0]?.split("/")[0]}/`;
  if (!entries.has(`${folder}manifest.json`) || !names.every((name) => name.startsWith(folder))) {
    return t("validation.noManifest");
  }
  return new Map([...entries].map(([name, data]) => [name.slice(folder.length), data]));
}

// Le blob URL dei PDF vanno liberate con `releasePack`.
export function readPackZip(bytes: Uint8Array, origin: string): ZipResult {
  const fail = (error: string): ZipResult => ({ ok: false, error });
  const entries = openZip(bytes);
  if (typeof entries === "string") {
    return fail(entries);
  }

  const decoder = new TextDecoder(); // toglie il BOM
  let manifest: unknown;
  try {
    manifest = JSON.parse(decoder.decode(entries.get("manifest.json")));
  } catch {
    return fail(t("validation.badManifest"));
  }

  const text = new Map<string, string>();
  const urls = new Map<string, string>();
  for (const [path, data] of entries) {
    if (/\.(txt|csv|md)$/.test(path)) {
      text.set(path, decoder.decode(data));
    } else if (path.endsWith(".pdf")) {
      urls.set(path, URL.createObjectURL(new Blob([data.slice()], { type: "application/pdf" })));
    }
  }
  return { ok: true, pack: { origin, manifest, text, urls } };
}

export function releasePack(pack: RawPack): void {
  for (const url of pack.urls.values()) {
    URL.revokeObjectURL(url);
  }
}
