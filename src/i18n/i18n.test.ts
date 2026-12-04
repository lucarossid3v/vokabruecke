import { afterEach, describe, expect, it } from "vitest";
import { languageName } from "../game/profiles";
import { DICTIONARIES, LOCALES, resolveLocale, setLocale, t, tn } from ".";

// Ogni testo del dizionario con la sua chiave a punti.
function flatten(node: object, prefix = ""): [string, string][] {
  return Object.entries(node).flatMap(([key, value]) =>
    typeof value === "string" ? [[prefix + key, value]] : flatten(value, `${prefix}${key}.`),
  );
}

const placeholders = (text: string): string[] => (text.match(/\{\w+\}/g) ?? []).sort();

const reference = new Map(flatten(DICTIONARIES.en));

afterEach(() => setLocale("en"));

describe("dizionari", () => {
  it("c'è un dizionario per ogni lingua del selettore", () => {
    expect(LOCALES.map(({ value }) => value).sort()).toEqual(Object.keys(DICTIONARIES).sort());
  });

  for (const { value } of LOCALES) {
    it(`${value}: stesse chiavi e segnaposto dell'inglese, nessun testo vuoto`, () => {
      const entries = flatten(DICTIONARIES[value]);
      expect(entries.map(([key]) => key).sort()).toEqual([...reference.keys()].sort());
      for (const [key, text] of entries) {
        expect(text.trim(), key).not.toBe("");
        expect(placeholders(text), key).toEqual(placeholders(reference.get(key)!));
      }
    });
  }
});

describe("lingua dell'interfaccia", () => {
  it("prende la prima lingua del browser che ha un dizionario", () => {
    expect(resolveLocale(["it-CH", "en"])).toBe("it");
    expect(resolveLocale(["fr", "en-US", "it"])).toBe("en");
    expect(resolveLocale(["fr"])).toBe("en");
    expect(resolveLocale([])).toBe("en");
  });

  it("riempie i segnaposto e sceglie il plurale", () => {
    expect(t("typing.prompt", { language: "German" })).toBe("Type in German");
    expect(tn("menu.pairsDue", 1)).toBe("1 pair due");
    expect(tn("menu.pairsDue", 0)).toBe("0 pairs due");
    setLocale("it");
    expect(tn("menu.pairsDue", 2)).toBe("2 coppie in scadenza");
  });

  it("i nomi delle lingue seguono l'interfaccia", () => {
    expect(languageName("de-CH")).toBe("German");
    setLocale("it");
    expect(languageName("de")).toBe("tedesco");
  });
});
