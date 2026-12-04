import { beforeAll, describe, expect, it, vi } from "vitest";
import { setLocale } from "../i18n";
import {
  hasPlayablePairs,
  initContent,
  loadCollection,
  passiveLists,
  passiveWordCollections,
  referenceGroups,
  sentenceGroups,
} from "./catalog";
import { builtinSource } from "./content-source";
import { setActiveCourse } from "./course";
import { parsePack } from "./pack";
import type { GameMode } from "./types";

const MODES: GameMode[] = [
  "match",
  "articles",
  "cases",
  "typing",
  "listening",
  "plurals",
  "cloze",
  "speaking",
];

const manifest = {
  format: 1,
  id: "prova",
  title: "Prova",
  sourceLang: "en",
  targetLang: "es",
  author: "x",
  license: "CC0",
  version: "1.0.0",
  sections: [
    {
      type: "words",
      groups: [{ title: "Words", collections: [{ file: "words/a.txt", title: "A" }] }],
    },
  ],
};

const errorsOf = (value: unknown, files = ["words/a.txt"]): string[] => {
  const result = parsePack(value, new Set(files));
  return result.ok ? [] : result.errors;
};

describe("parsePack", () => {
  beforeAll(() => setLocale("it"));

  it("scrive gli errori nella lingua dell'interfaccia", () => {
    setLocale("en");
    expect(errorsOf({ ...manifest, format: 2 })).toEqual(["unsupported format: 2"]);
    setLocale("it");
  });

  it("accetta un manifest valido", () => {
    expect(errorsOf(manifest)).toEqual([]);
  });

  it("segnala formato, campi, lingue e file mancanti", () => {
    expect(errorsOf(undefined)).toHaveLength(1);
    expect(errorsOf({ ...manifest, format: 2 })).toEqual(["formato non supportato: 2"]);
    expect(errorsOf({ ...manifest, author: "" })).toEqual(["campo mancante: author"]);
    expect(errorsOf({ ...manifest, targetLang: "!!" })).toHaveLength(1);
    expect(errorsOf(manifest, [])).toEqual(["file mancante: words/a.txt"]);
    expect(errorsOf({ ...manifest, id: "legacy" })).toHaveLength(1);
  });

  it("rifiuta due raccolte con lo stesso id", () => {
    const collections = [
      { file: "words/a.txt", title: "A" },
      { file: "other/a.txt", title: "B" },
    ];
    const twice = {
      ...manifest,
      sections: [{ type: "words", groups: [{ title: "W", collections }] }],
    };
    expect(errorsOf(twice, ["words/a.txt", "other/a.txt"])).toEqual(["id di raccolta doppio: a"]);
  });
});

describe("pacchetti inclusi nella build", () => {
  it("si caricano senza errori né righe scartate", async () => {
    const warn = vi.spyOn(console, "warn");
    expect(await initContent([builtinSource])).toEqual([]);
    for (const group of [...sentenceGroups(false), ...sentenceGroups(true)]) {
      for (const { id } of group.collections) {
        expect(loadCollection(id).length).toBeGreaterThan(0);
      }
    }
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it.each(["it", "en"])("in %s → de ogni modalità ha qualcosa da giocare", async (source) => {
    await initContent([builtinSource]);
    setActiveCourse({ source, target: "de" });
    for (const mode of MODES) {
      expect(hasPlayablePairs(mode), mode).toBe(true);
    }
    expect(passiveWordCollections()).not.toHaveLength(0);
    expect(passiveLists()).toHaveLength(2);
    expect(referenceGroups().flatMap((group) => group.docs)).toHaveLength(5);
  });
});
