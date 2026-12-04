// Formato dei pacchetti di contenuti (`format: 1`, specifica in docs/pack-format.md):
// un `manifest.json` e i file delle sezioni, coi percorsi relativi al manifest.

import { languageName, profileFor } from "./profiles";
import { t } from "../i18n";

export const PACK_FORMAT = 1;

export const SECTION_TYPES = [
  "words",
  "sentences",
  "cases",
  "passive",
  "reference",
  "lessons",
] as const;

export type SectionType = (typeof SECTION_TYPES)[number];

const EXTENSIONS: Record<SectionType, string> = {
  words: ".txt",
  sentences: ".txt",
  cases: ".txt",
  passive: ".csv",
  reference: ".md",
  lessons: ".pdf",
};

// Id derivati, che un file non può avere.
const RESERVED_IDS = ["da_ascolto_passivo", "dalla_chat"];

export interface PackCollection {
  // Nome del file senza cartella ed estensione: unico nel pacchetto.
  id: string;
  file: string;
  // Obbligatorio tranne per riferimento (primo `# titolo`) e lezioni (nome del file).
  title?: string;
  difficulty?: "easy";
}

export interface PackGroup {
  // Vuoto solo per l'ascolto passivo, che ha un elenco senza gruppi.
  title: string;
  collections: PackCollection[];
}

export interface PackSection {
  type: SectionType;
  groups: PackGroup[];
}

export interface PackManifest {
  id: string;
  title: string;
  sourceLang: string;
  targetLang: string;
  level?: string;
  author: string;
  license: string;
  version: string;
  sections: PackSection[];
}

export type PackResult = { ok: true; pack: PackManifest } | { ok: false; errors: string[] };

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function languageCode(value: unknown): string | null {
  try {
    return Intl.getCanonicalLocales(text(value))[0] ?? null;
  } catch {
    return null;
  }
}

// `files`: i percorsi dei file che il pacchetto contiene davvero.
export function parsePack(manifest: unknown, files: ReadonlySet<string>): PackResult {
  if (!isObject(manifest)) {
    return { ok: false, errors: [t("validation.notObject")] };
  }
  if (manifest.format !== PACK_FORMAT) {
    return {
      ok: false,
      errors: [t("validation.unsupportedFormat", { format: String(manifest.format) })],
    };
  }
  const errors: string[] = [];
  const required = (field: string): string => {
    const value = text(manifest[field]);
    if (!value) {
      errors.push(t("validation.missingField", { field }));
    }
    return value;
  };
  const language = (field: string): string => {
    const code = languageCode(manifest[field]);
    if (!code) {
      errors.push(t("validation.invalidLanguage", { field }));
    }
    return code ?? "";
  };

  const id = required("id");
  // `local` e `local-…` sono le parole della chat, `legacy` i progressi senza pacchetto.
  if (id && (!/^[a-z0-9][a-z0-9._-]*$/i.test(id) || /^(local(-.*)?|legacy)$/.test(id))) {
    errors.push(t("validation.invalidId", { id }));
  }
  const pack: PackManifest = {
    id,
    title: required("title"),
    sourceLang: language("sourceLang"),
    targetLang: language("targetLang"),
    author: required("author"),
    license: required("license"),
    version: required("version"),
    sections: [],
  };
  if (text(manifest.level)) {
    pack.level = text(manifest.level);
  }

  const ids = new Set<string>();

  const parseCollection = (raw: unknown, type: SectionType): PackCollection | null => {
    const file = isObject(raw) ? text(raw.file) : "";
    if (!isObject(raw) || !file) {
      errors.push(t("validation.noFile", { section: type }));
      return null;
    }
    if (!file.endsWith(EXTENSIONS[type])) {
      errors.push(
        t("validation.wrongExtension", { file, section: type, extension: EXTENSIONS[type] }),
      );
      return null;
    }
    if (!files.has(file)) {
      errors.push(t("validation.missingFile", { file }));
      return null;
    }
    const collectionId = file.slice(file.lastIndexOf("/") + 1, -EXTENSIONS[type].length);
    if (!collectionId || /[:\t]/.test(collectionId) || RESERVED_IDS.includes(collectionId)) {
      errors.push(t("validation.badFileName", { file }));
      return null;
    }
    if (ids.has(collectionId)) {
      errors.push(t("validation.duplicateId", { id: collectionId }));
      return null;
    }
    ids.add(collectionId);
    const collection: PackCollection = { id: collectionId, file };
    const title = text(raw.title);
    if (title) {
      collection.title = title;
    } else if (type !== "reference" && type !== "lessons") {
      errors.push(t("validation.missingTitle", { file }));
    }
    if (raw.difficulty === "easy") {
      collection.difficulty = "easy";
    } else if (raw.difficulty !== undefined) {
      errors.push(t("validation.unknownDifficulty", { file }));
    }
    return collection;
  };

  const sections = Array.isArray(manifest.sections) ? manifest.sections : [];
  if (sections.length === 0) {
    errors.push(t("validation.noSections"));
  }
  for (const section of sections) {
    const type = SECTION_TYPES.find((candidate) => isObject(section) && section.type === candidate);
    if (!isObject(section) || !type) {
      errors.push(
        t("validation.unknownSection", { section: String(isObject(section) && section.type) }),
      );
      continue;
    }
    if (type === "cases" && pack.targetLang && !profileFor(pack.targetLang).cases) {
      errors.push(t("validation.casesUnsupported", { language: languageName(pack.targetLang) }));
      continue;
    }
    const groups: PackGroup[] = [];
    for (const group of Array.isArray(section.groups) ? section.groups : []) {
      if (!isObject(group) || !Array.isArray(group.collections)) {
        errors.push(t("validation.invalidGroup", { section: type }));
        continue;
      }
      const title = text(group.title);
      if (!title && type !== "passive") {
        errors.push(t("validation.untitledGroup", { section: type }));
      }
      const collections = group.collections.flatMap((raw) => parseCollection(raw, type) ?? []);
      groups.push({ title, collections });
    }
    if (groups.length === 0) {
      errors.push(t("validation.noGroups", { section: type }));
    }
    pack.sections.push({ type, groups });
  }

  return errors.length > 0 ? { ok: false, errors } : { ok: true, pack };
}
