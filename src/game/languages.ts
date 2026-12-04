import { profileFor, type LanguageProfile } from "./profiles";

// Lingue (codici BCP-47) di ogni pacchetto: le registra il catalogo al caricamento.

export interface Languages {
  source: string;
  target: string;
}

// Vale per le coppie senza pacchetto noto (`legacy`, parole `local` della chat), nate
// quando l'app era solo IT→DE.
export const FALLBACK: Languages = { source: "it", target: "de" };

// Le lingue viste restano salvate: i progressi di un pacchetto eliminato non devono
// passare nel corso IT→DE.
const STORAGE_KEY = "vokabruecke:pack-languages:v1";

// Parole salvate dalla chat nei corsi diversi da IT→DE.
const LOCAL_COURSE = /^local-([a-z]+)-([a-z]+)$/;

const registry = new Map<string, Languages>();

function remembered(): Record<string, Languages> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, Languages>;
  } catch {
    return {};
  }
}

let memory: Record<string, Languages> | null = null;

export function resetLanguages(): void {
  registry.clear();
  memory = null;
}

export function registerLanguages(packId: string, languages: Languages): void {
  registry.set(packId, languages);
  memory = { ...remembered(), [packId]: languages };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
  } catch {
    // Senza localStorage non ci sono nemmeno progressi da distinguere.
  }
}

export function languagesOf(packId?: string): Languages {
  if (!packId) {
    return FALLBACK;
  }
  const local = LOCAL_COURSE.exec(packId);
  if (local) {
    return { source: local[1]!, target: local[2]! };
  }
  const known = registry.get(packId);
  if (known) {
    return known;
  }
  memory ??= remembered();
  return memory[packId] ?? FALLBACK;
}

// Le lingue dei pacchetti caricati ora, nell'ordine di caricamento.
export function registeredLanguages(): Languages[] {
  return [...registry.values()];
}

// "de-CH" → "DE".
export function languageLabel(code: string): string {
  return code.split("-")[0]!.toUpperCase();
}

export function profilesFor(languages: Languages): {
  source: LanguageProfile;
  target: LanguageProfile;
} {
  return { source: profileFor(languages.source), target: profileFor(languages.target) };
}

export function profilesOf(packId?: string): { source: LanguageProfile; target: LanguageProfile } {
  return profilesFor(languagesOf(packId));
}
