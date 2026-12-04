// Controllo di un pacchetto prima dell'import: il manifest (`parsePack`) e poi ogni file col
// suo parser. Gli errori bloccano l'import; gli avvisi dicono quali righe verranno scartate.

import { parseCases } from "./cases";
import { parsePairs } from "./collections";
import type { RawPack } from "./content-source";
import { t } from "../i18n";
import type { Languages } from "./languages";
import { parsePack, type PackManifest, type SectionType } from "./pack";
import { parsePassive } from "./passive";
import { parseSentences } from "./sentences";
import type { LineWarn } from "./warn";

export interface PackWarning {
  file: string;
  message: string;
}

export type Validation =
  | { ok: false; errors: string[] }
  | {
      ok: true;
      pack: PackManifest;
      warnings: PackWarning[];
      // Righe valide per sezione; per riferimento e lezioni, il numero di file.
      counts: Partial<Record<SectionType, number>>;
    };

function countRows(
  type: SectionType,
  text: string,
  file: string,
  warn: LineWarn,
  languages: Languages,
): number {
  switch (type) {
    case "words":
      return parsePairs(text, file, warn, languages).length;
    case "sentences":
      return parseSentences(text, file, warn).length;
    case "cases":
      return parseCases(text, file, warn).length;
    case "passive":
      return parsePassive(text, file, warn).filter((item) => item.type === "line").length;
    default:
      return 1;
  }
}

export function validatePack(raw: RawPack): Validation {
  const result = parsePack(raw.manifest, new Set([...raw.text.keys(), ...raw.urls.keys()]));
  if (!result.ok) {
    return result;
  }
  const warnings: PackWarning[] = [];
  const counts: Partial<Record<SectionType, number>> = {};
  const languages = { source: result.pack.sourceLang, target: result.pack.targetLang };
  for (const { type, groups } of result.pack.sections) {
    for (const { file } of groups.flatMap((group) => group.collections)) {
      const warn: LineWarn = (line, message) =>
        warnings.push({ file, message: t("validation.line", { line, message }) });
      const rows = countRows(type, raw.text.get(file) ?? "", file, warn, languages);
      if (rows === 0) {
        warnings.push({ file, message: t("validation.noValidLines") });
      }
      counts[type] = (counts[type] ?? 0) + rows;
    }
  }
  return { ok: true, pack: result.pack, warnings, counts };
}
