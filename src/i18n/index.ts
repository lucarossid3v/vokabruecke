// Testi dell'interfaccia. `en.ts` è il dizionario di riferimento; le altre lingue hanno la
// stessa forma (lo controlla `tsc`) e gli stessi segnaposto (lo controlla il test). La lingua
// si sceglie dal browser o dalle Impostazioni; i testi si leggono con `t` e `tn` al momento di
// disegnare, mai in costanti di modulo.

import en, { type Messages, type Reference } from "./en";
import it from "./it";

export const DICTIONARIES = { en, it } satisfies Record<string, Messages>;

export type Locale = keyof typeof DICTIONARIES;
export type LocalePreference = Locale | "system";

// Ogni lingua col suo nome, per il selettore.
export const LOCALES: { value: Locale; name: string }[] = [
  { value: "en", name: "English" },
  { value: "it", name: "Italiano" },
];

const FALLBACK_LOCALE: Locale = "en";
const STORAGE_KEY = "vokabruecke:locale";

let locale: Locale = FALLBACK_LOCALE;

export const getLocale = (): Locale => locale;

export function setLocale(next: Locale): void {
  locale = next;
}

function isLocale(code: unknown): code is Locale {
  return LOCALES.some(({ value }) => value === code);
}

// La prima delle lingue preferite che ha un dizionario ("it-CH" → "it").
export function resolveLocale(preferred: readonly string[]): Locale {
  return (
    preferred.map((code) => code.split("-")[0]!.toLowerCase()).find(isLocale) ?? FALLBACK_LOCALE
  );
}

export function getLocalePreference(): LocalePreference {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return isLocale(raw) ? raw : "system";
  } catch {
    return "system";
  }
}

export function setLocalePreference(preference: LocalePreference): void {
  try {
    if (preference === "system") {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, preference);
    }
  } catch {
    console.warn("Impossibile salvare la lingua (localStorage non disponibile).");
  }
}

export function applyLocale(): void {
  const preference = getLocalePreference();
  setLocale(preference === "system" ? resolveLocale(navigator.languages) : preference);
  document.documentElement.lang = locale;
}

// Chiavi a punti: `menu.subtitle`.
type Leaves<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Leaves<T[K]>}`;
}[keyof T & string];

type PluralLeaves<T> = {
  [K in keyof T & string]: T[K] extends string
    ? never
    : T[K] extends { one: string; other: string }
      ? K
      : `${K}.${PluralLeaves<T[K]>}`;
}[keyof T & string];

export type TextKey = Leaves<Reference>;
export type PluralKey = PluralLeaves<Reference>;

type ValueAt<T, P> = P extends `${infer Head}.${infer Rest}`
  ? Head extends keyof T
    ? ValueAt<T[Head], Rest>
    : never
  : P extends keyof T
    ? T[P]
    : never;

type Placeholders<S> = S extends `${string}{${infer Name}}${infer Rest}`
  ? Name | Placeholders<Rest>
  : never;

// I segnaposto del testo inglese diventano parametri obbligatori.
type Params<S> = [Placeholders<S>] extends [never]
  ? []
  : [params: Record<Placeholders<S>, string | number>];

function lookup(key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown> | undefined)?.[part],
      DICTIONARIES[locale],
    );
}

function fill(text: string, params: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (match, name: string) => String(params[name] ?? match));
}

export function t<K extends TextKey>(key: K, ...[params]: Params<ValueAt<Reference, K>>): string {
  return fill(lookup(key) as string, params ?? {});
}

// Plurale: la forma `one` o `other` secondo la lingua, con `{count}` già riempito.
export function tn(
  key: PluralKey,
  count: number,
  params: Record<string, string | number> = {},
): string {
  const forms = lookup(key) as { one: string; other: string };
  const form = new Intl.PluralRules(locale).select(count) === "one" ? forms.one : forms.other;
  return fill(form, { count, ...params });
}

export const formatNumber = (value: number, options?: Intl.NumberFormatOptions): string =>
  value.toLocaleString(locale, options);

export const formatDate = (time: number): string => new Date(time).toLocaleDateString(locale);

export const compareText = (a: string, b: string): number => a.localeCompare(b, locale);
