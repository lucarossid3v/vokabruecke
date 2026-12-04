import type { LanguageProfile } from "./profiles";

// Maiuscole e spazi non contano; secondo il profilo, nemmeno dieresi (ä = ae) o accenti,
// così si può scrivere anche senza la tastiera della lingua.
export function normalize(text: string, profile: LanguageProfile): string {
  let result = text.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ").replace(/’/g, "'");
  for (const [from, to] of Object.entries(profile.foldings)) {
    result = result.replaceAll(from, to);
  }
  if (profile.stripMarks) {
    result = result
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .normalize("NFC");
  }
  return result;
}
