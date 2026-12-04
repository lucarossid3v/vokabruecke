import { beforeAll, describe, expect, it, vi } from "vitest";
import { setLocale } from "../i18n";
import { checkPlural, checkTyped } from "./answers";
import { parsePairs } from "./collections";
import { registerLanguages } from "./languages";
import { normalize } from "./normalize";
import { articleOf, parseNoun, supportsMode } from "./nouns";
import { parsePack } from "./pack";
import { de, profileFor, speechLangFor } from "./profiles";
import { checkSpoken } from "./spoken";
import type { WordPair } from "./types";

const pair = (source: string, target: string, packId: string): WordPair => ({
  source,
  target,
  packId,
});

beforeAll(() => {
  for (const [id, target] of [
    ["x-de", "de"],
    ["x-it", "it"],
    ["x-fr", "fr"],
    ["x-es", "es"],
    ["x-el", "el"],
  ]) {
    registerLanguages(id!, { source: "en", target: target! });
  }
});

describe("profileFor", () => {
  it("usa il subtag primario e tiene la regione per la voce", () => {
    expect(profileFor("de-CH")).toBe(de);
    expect(speechLangFor("de-CH")).toBe("de-CH");
    expect(speechLangFor("es")).toBe("es-ES");
  });
});

describe("normalize", () => {
  it("applica dieresi e accenti secondo la lingua", () => {
    expect(normalize("Straße  Über", de)).toBe("strasse ueber");
    expect(normalize("Café", profileFor("es"))).toBe("cafe");
    expect(normalize("Sœur", profileFor("fr"))).toBe("soeur");
    expect(normalize("Café", de)).toBe("café");
    expect(normalize("Ναί", profileFor("el"))).toBe("ναί");
  });
});

describe("articoli", () => {
  it("la risposta senza articolo è quasi giusta", () => {
    expect(checkTyped("casa", pair("house", "la casa", "x-es"))).toBe("partial");
    expect(checkTyped("el casa", pair("house", "la casa", "x-es"))).toBe("partial");
    expect(checkTyped("la casa", pair("house", "la casa", "x-es"))).toBe("correct");
    expect(checkTyped("cafe", pair("coffee", "café", "x-es"))).toBe("correct");
    expect(checkTyped("eau", pair("water", "l'eau", "x-fr"))).toBe("partial");
    expect(checkTyped("l’eau", pair("water", "l'eau", "x-fr"))).toBe("correct");
    expect(checkTyped("Haus", pair("house", "das Haus", "x-de"))).toBe("partial");
    expect(articleOf(pair("water", "l'eau", "x-fr"))).toBe("l'");
  });

  it("solo il tedesco ha il genere da indovinare", () => {
    expect(parseNoun(pair("house", "das Haus", "x-de"))?.article).toBe("das");
    expect(parseNoun(pair("house", "la casa", "x-es"))).toBeNull();
    expect(supportsMode("articles", pair("house", "la casa", "x-es"))).toBe(false);
  });
});

describe("plurali", () => {
  it("si abbinano col marcatore della lingua di partenza", () => {
    const pairs = parsePairs("house;das Haus\nhouse (plural);die Häuser", "c", undefined, {
      source: "en",
      target: "de",
    });
    expect(pairs[1]?.singular).toBe("das Haus");
    expect(checkPlural("Haeuser", { ...pairs[1]!, packId: "x-de" })).toBe("correct");
  });
});

describe("parlato", () => {
  it("riporta le cifre in parole nella lingua d'arrivo", () => {
    expect(checkSpoken(["17"], pair("seventeen", "diecisiete", "x-es")).outcome).toBe("correct");
    expect(checkSpoken(["17"], pair("seventeen", "dix-sept", "x-fr")).outcome).toBe("correct");
    expect(checkSpoken(["5"], pair("five", "fünf", "x-de")).outcome).toBe("correct");
  });

  it("segnala l'articolo mancante", () => {
    expect(checkSpoken(["eau"], pair("water", "l'eau", "x-fr")).outcome).toBe("partial");
  });
});

describe("sezione casi", () => {
  beforeAll(() => setLocale("it"));

  it("è rifiutata per una lingua senza casi", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = parsePack(
      {
        format: 1,
        id: "en-es",
        title: "t",
        sourceLang: "en",
        targetLang: "es",
        author: "a",
        license: "l",
        version: "1",
        sections: [
          {
            type: "cases",
            groups: [{ title: "g", collections: [{ file: "cases/a.txt", title: "a" }] }],
          },
        ],
      },
      new Set(["cases/a.txt"]),
    );
    expect(result).toEqual({
      ok: false,
      errors: ["sezione cases non supportata per la lingua: spagnolo"],
    });
  });
});
