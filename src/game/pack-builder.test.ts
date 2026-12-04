import { describe, expect, it } from "vitest";
import { addCollection as add, cleanPasted, slug, type Addition } from "./pack-builder";
import { validatePack } from "./pack-validate";
import { readPackZip } from "./pack-zip";

const addition = (over: Partial<Addition> = {}): Addition => ({
  prompt: "words",
  title: "Casa",
  text: "casa;das Haus\n",
  source: "it",
  target: "de",
  packTitle: "I miei contenuti",
  groupTitle: "Generati",
  ...over,
});

function check(zip: Uint8Array) {
  const read = readPackZip(zip, "mine");
  if (!read.ok) {
    throw new Error(read.error);
  }
  const result = validatePack(read.pack);
  if (!result.ok) {
    throw new Error(result.errors.join(", "));
  }
  return { ...result, text: read.pack.text };
}

const files = (zip: Uint8Array) =>
  check(zip).pack.sections.flatMap(({ groups }) =>
    groups.flatMap((group) => group.collections.map(({ file }) => file)),
  );

const addCollection = (zip: Uint8Array | null, over: Addition) => add(zip, over).zip;

describe("cleanPasted", () => {
  it("tiene solo il contenuto dei blocchi di codice", () => {
    expect(cleanPasted("Ecco:\r\n```csv\r\na;b\r\n```\r\nSpero aiuti!")).toBe("a;b\n");
  });

  it("toglie BOM e blocchi non chiusi", () => {
    expect(cleanPasted("\uFEFF```\na;b\nc;d")).toBe("a;b\nc;d\n");
    expect(cleanPasted("  \n ")).toBe("");
  });
});

describe("slug", () => {
  it("ricava un nome di file", () => {
    expect(slug("  Al caffè: è tardi! ")).toBe("al-caffe-e-tardi");
    expect(slug("がっこう")).toBe("がっこう");
    expect(slug("???")).toBe("list");
  });
});

describe("addCollection", () => {
  it("crea un pacchetto valido", () => {
    const result = check(addCollection(null, addition()));
    expect(result.pack.id).toBe("mine-it-de");
    expect(result.pack.version).toBe("1.0.0");
    expect(result.warnings).toEqual([]);
  });

  it("aggiunge raccolte con id diversi anche a parità di titolo", () => {
    let zip = addCollection(null, addition());
    for (const prompt of ["sentences", "sentences-easy"] as const) {
      zip = addCollection(zip, addition({ prompt, text: "Una casa.;Ein Haus.;Haus\n" }));
    }
    zip = addCollection(zip, addition({ prompt: "passive", text: "Hallo!;Ciao!\n" }));
    expect(files(zip)).toEqual([
      "words/casa.txt",
      "sentences/casa-2.txt",
      "sentences/casa_easy.txt",
      "passive_listen/casa-3.csv",
    ]);
    expect(check(zip).pack.version).toBe("1.0.3");
  });

  it("riscrive la raccolta con lo stesso titolo", () => {
    const zip = addCollection(
      addCollection(null, addition()),
      addition({ text: "tavolo;der Tisch\n" }),
    );
    expect(files(zip)).toEqual(["words/casa.txt"]);
    expect(check(zip).text.get("words/casa.txt")).toBe("tavolo;der Tisch\n");
  });
});
