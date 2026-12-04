import { getLocale } from "../../i18n";
import { de } from "./de";
import { en } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { it } from "./it";
import type { LanguageProfile } from "./types";

export type {
  CaseRules,
  ChatLevel,
  ChatProfile,
  LanguageProfile,
  Paradigm,
  Scenario,
} from "./types";
export { de, en, es, fr, it };

const PROFILES: Record<string, LanguageProfile> = { de, en, es, fr, it };

// "de-CH" → "de".
export function primaryLanguage(code: string): string {
  return code.split("-")[0]!.toLowerCase();
}

// Lingua senza profilo: contano solo maiuscole e spazi, senza toccare i caratteri
// (non rompere scritture non latine).
function genericProfile(code: string): LanguageProfile {
  return {
    code,
    speechLang: code,
    foldings: {},
    stripMarks: false,
    articles: [],
    specialChars: [],
    numbers: [],
    pluralMarker: "plural",
  };
}

export function profileFor(code: string): LanguageProfile {
  const primary = primaryLanguage(code);
  return PROFILES[primary] ?? genericProfile(primary);
}

// La regione indicata dal pacchetto (`de-CH`) vince su quella del profilo.
export function speechLangFor(code: string): string {
  return code.includes("-") ? code : profileFor(code).speechLang;
}

// Nome della lingua, di default in quella dell'interfaccia. `locale` serve ai testi che hanno
// una lingua fissa (il prompt italiano della chat).
export function languageName(code: string, locale: string = getLocale()): string {
  const primary = primaryLanguage(code);
  return new Intl.DisplayNames(locale, { type: "language" }).of(primary) ?? primary;
}
