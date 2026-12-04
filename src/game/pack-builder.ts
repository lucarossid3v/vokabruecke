// Il pacchetto personale costruito incollando le risposte di un'AI: uno per corso, e ogni
// incolla aggiunge (o sostituisce) una raccolta. Qui c'è la logica, senza DOM né archivio.

import { zipSync } from "fflate";
import { PACK_FORMAT, type SectionType } from "./pack";
import { openZip } from "./pack-zip";
import { primaryLanguage } from "./profiles";
import { PROMPT_SECTIONS, type PromptId } from "./prompts";

export interface Addition {
  prompt: PromptId;
  title: string;
  // Il contenuto del file, già ripulito con `cleanPasted`.
  text: string;
  // Codici BCP-47: valgono solo quando il pacchetto è nuovo.
  source: string;
  target: string;
  // Titoli salvati nel manifest, nella lingua dell'interfaccia del momento.
  packTitle: string;
  groupTitle: string;
}

interface Collection {
  file: string;
  title?: string;
  difficulty?: string;
}

interface Manifest {
  version: string;
  sections: { type: SectionType; groups: { title?: string; collections: Collection[] }[] }[];
  [key: string]: unknown;
}

export const personalPackId = (source: string, target: string): string =>
  `mine-${primaryLanguage(source)}-${primaryLanguage(target)}`;

// Quello che l'AI ha scritto, senza ciò che non è il file: se ci sono blocchi ``` si tiene il
// loro contenuto, altrimenti tutto il testo.
export function cleanPasted(raw: string): string {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const blocks = [...text.matchAll(/^[ \t]*```[^\n]*\n([\s\S]*?)^[ \t]*```[ \t]*$/gm)];
  const content =
    blocks.length > 0
      ? blocks.map((block) => block[1]).join("\n")
      : text.replace(/^[ \t]*```.*$/gm, "");
  const trimmed = content.trim();
  return trimmed ? `${trimmed}\n` : "";
}

// Il nome del file: lettere (di qualunque scrittura) e cifre, il resto diventa "-".
export function slug(title: string): string {
  const result = title
    .normalize("NFKD")
    .replace(/(?<=\p{Script=Latin})\p{M}+/gu, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .slice(0, 40)
    .replace(/^-+|-+$/g, "");
  return result || "list";
}

const idOf = (file: string): string => file.slice(file.lastIndexOf("/") + 1).replace(/\.\w+$/, "");

function nextVersion(version: string): string {
  return version.replace(/\d+$/, (patch) => String(Number(patch) + 1));
}

function newManifest(addition: Addition): Manifest {
  return {
    format: PACK_FORMAT,
    id: personalPackId(addition.source, addition.target),
    title: addition.packTitle,
    sourceLang: addition.source,
    targetLang: addition.target,
    author: "me",
    license: "private",
    version: "1.0.0",
    sections: [],
  };
}

// Lo zip del pacchetto con la raccolta in più. Stessa sezione, difficoltà e titolo =
// stessa raccolta: si riscrive il file, così i progressi restano. Lancia un errore se lo
// zip esistente non si legge.
export function addCollection(
  existing: Uint8Array | null,
  addition: Addition,
): { zip: Uint8Array<ArrayBuffer>; file: string } {
  let files = new Map<string, Uint8Array>();
  let manifest = newManifest(addition);
  if (existing) {
    const entries = openZip(existing);
    if (typeof entries === "string") {
      throw new Error(entries);
    }
    files = entries;
    manifest = JSON.parse(new TextDecoder().decode(entries.get("manifest.json"))) as Manifest;
    manifest.version = nextVersion(manifest.version);
  }

  const { type, folder, extension, easy } = PROMPT_SECTIONS[addition.prompt];
  const title = addition.title.trim();
  let section = manifest.sections.find((candidate) => candidate.type === type);
  if (!section) {
    section = { type, groups: [] };
    manifest.sections.push(section);
  }
  const all = manifest.sections.flatMap(({ groups }) => groups.flatMap((g) => g.collections));
  let collection = section.groups
    .flatMap((group) => group.collections)
    .find((c) => c.title === title && (c.difficulty === "easy") === (easy === true));

  if (!collection) {
    const ids = new Set(all.map(({ file }) => idOf(file)));
    const suffix = easy ? "_easy" : "";
    let id = `${slug(title)}${suffix}`;
    for (let n = 2; ids.has(id) || files.has(`${folder}/${id}${extension}`); n++) {
      id = `${slug(title)}-${n}${suffix}`;
    }
    collection = {
      file: `${folder}/${id}${extension}`,
      title,
      ...(easy ? { difficulty: "easy" } : {}),
    };
    // L'ascolto passivo ha un elenco senza gruppi.
    const groupTitle = type === "passive" ? undefined : addition.groupTitle;
    let group = section.groups.find((candidate) => candidate.title === groupTitle);
    if (!group) {
      group = { ...(groupTitle ? { title: groupTitle } : {}), collections: [] };
      section.groups.push(group);
    }
    group.collections.push(collection);
  }

  const encoder = new TextEncoder();
  files.set(collection.file, encoder.encode(addition.text));
  files.set("manifest.json", encoder.encode(JSON.stringify(manifest, null, 2)));
  const zip = zipSync(Object.fromEntries(files)) as Uint8Array<ArrayBuffer>;
  return { zip, file: collection.file };
}
