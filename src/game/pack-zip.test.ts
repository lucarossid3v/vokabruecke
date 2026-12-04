import { zipSync } from "fflate";
import { beforeAll, describe, expect, it } from "vitest";
import { setLocale } from "../i18n";
import { validatePack } from "./pack-validate";
import { readPackZip, releasePack } from "./pack-zip";
import { extrasZip } from "./test-sources";

const encode = (text: string) => new TextEncoder().encode(text);

const manifest = JSON.stringify({
  format: 1,
  id: "prova",
  title: "Prova",
  sourceLang: "it",
  targetLang: "de",
  author: "x",
  license: "CC0",
  version: "1.0.0",
  sections: [
    {
      type: "words",
      groups: [{ title: "W", collections: [{ file: "words/a.txt", title: "A" }] }],
    },
    {
      type: "lessons",
      groups: [{ title: "L", collections: [{ file: "lessons/01_Uno.pdf" }] }],
    },
  ],
});

const zip = (files: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, encode(text)])));

const files = {
  "manifest.json": manifest,
  "words/a.txt": "﻿casa;das Haus\nrotta",
  "lessons/01_Uno.pdf": "%PDF",
};

const read = (bytes: Uint8Array) => {
  const result = readPackZip(bytes, "prova.zip");
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.pack;
};

const errorOf = (bytes: Uint8Array) => {
  const result = readPackZip(bytes, "prova.zip");
  return result.ok ? undefined : result.error;
};

beforeAll(() => setLocale("it"));

describe("readPackZip", () => {
  it("legge testi (senza BOM) e PDF", () => {
    const pack = read(zip(files));
    expect(pack.text.get("words/a.txt")).toBe("casa;das Haus\nrotta");
    expect(pack.urls.get("lessons/01_Uno.pdf")).toMatch(/^blob:/);
    releasePack(pack);
  });

  it("accetta un'unica cartella e ignora i metadati di macOS", () => {
    const inFolder = Object.fromEntries(
      Object.entries(files).map(([name, text]) => [`prova/${name}`, text]),
    );
    const pack = read(zip({ ...inFolder, "__MACOSX/prova/x": "", "prova/.DS_Store": "" }));
    expect([...pack.text.keys()]).toEqual(["words/a.txt"]);
    releasePack(pack);
  });

  it("rifiuta ciò che non è un pacchetto", () => {
    expect(errorOf(encode("non uno zip"))).toBe("non è uno zip leggibile");
    expect(errorOf(zip({ "a.txt": "" }))).toBe("manca manifest.json");
    expect(errorOf(zip({ "manifest.json": "{" }))).toBe("manifest.json non è un JSON valido");
    expect(errorOf(zip({ ...files, "../x.txt": "" }))).toBe("lo zip contiene percorsi non ammessi");
  });
});

describe("validatePack", () => {
  it("conta le righe valide e segnala quelle scartate con file e riga", () => {
    const pack = read(zip(files));
    const result = validatePack(pack);
    releasePack(pack);
    expect(result).toMatchObject({
      ok: true,
      counts: { words: 1, lessons: 1 },
      warnings: [{ file: "words/a.txt", message: expect.stringContaining("riga 2:") }],
    });
  });

  it("riporta gli errori del manifest", () => {
    const pack = read(zip({ "manifest.json": manifest }));
    const result = validatePack(pack);
    expect(result.ok ? [] : result.errors).toContain("file mancante: words/a.txt");
  });

  it("accetta gli extras senza avvisi", () => {
    expect(validatePack(read(extrasZip()))).toMatchObject({ ok: true, warnings: [] });
  });
});
