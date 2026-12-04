import { describe, expect, it, vi } from "vitest";
import { parseCases } from "./cases";
import { parsePairs } from "./collections";
import { parsePassive } from "./passive";
import { parseReference } from "./reference";
import { parseSentences } from "./sentences";

const silence = () => vi.spyOn(console, "warn").mockImplementation(() => {});

describe("parsePairs", () => {
  it("legge italiano;tedesco e scarta le righe incomplete", () => {
    const warn = silence();
    expect(parsePairs("casa;das Haus\nrotta\n\n", "c")).toEqual([
      { source: "casa", target: "das Haus", collectionId: "c" },
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("abbina il plurale al singolare che lo precede", () => {
    const pairs = parsePairs("casa;das Haus\ncasa (plurale);die Häuser", "c");
    expect(pairs[1]?.singular).toBe("das Haus");
  });
});

describe("parseSentences", () => {
  it("legge lacuna e glossario", () => {
    const [pair] = parseSentences("Ho fame.;Ich habe Hunger.;habe;Hunger=fame", "f");
    expect(pair?.blank).toBe("habe");
    expect(pair?.gloss).toHaveLength(1);
  });

  it("scarta la riga senza la parola nella frase", () => {
    const warn = silence();
    expect(parseSentences("Ciao;Hallo;Tschüss", "f")).toEqual([]);
    warn.mockRestore();
  });
});

describe("parseCases", () => {
  it("accetta la forma nel caso indicato e scarta le altre", () => {
    const warn = silence();
    const pairs = parseCases("Vedo il cane.;Ich sehe den Hund.;den;A\nx;Das ist gut.;Das;D", "k");
    expect(pairs).toEqual([
      {
        source: "Vedo il cane.",
        target: "Ich sehe den Hund.",
        collectionId: "k",
        blank: "den",
        grammarCase: "A",
      },
    ]);
    warn.mockRestore();
  });
});

describe("parsePassive", () => {
  it("salta l'intestazione e riconosce i titoli", () => {
    const items = parsePassive("Tedesco;Italiano\n— Teil —;— Parte —\nHallo;Ciao;;");
    expect(items.map((item) => item.type)).toEqual(["heading", "line"]);
  });
});

describe("parseReference", () => {
  it("legge titoli, elenchi e tabelle", () => {
    const blocks = parseReference("# T\n\n- a\n- b\n\n|x|y|\n|---|---|\n|1|2|");
    expect(blocks.map((block) => block.type)).toEqual(["heading", "list", "table"]);
  });
});

describe("avvisi dei parser", () => {
  it("passano riga e motivo a chi li raccoglie", () => {
    const warnings: [number, string][] = [];
    const warn = (line: number, message: string) => void warnings.push([line, message]);
    parsePairs("a;b\n\nrotta", "c", warn);
    parseSentences("x;Hallo;Hallo;Welt=mondo", "f", warn);
    parseCases("x;Das ist gut.;Das;Z", "k", warn);
    parsePassive("Tedesco;Italiano\nHallo", "p", warn);
    expect(warnings.map(([line]) => line)).toEqual([3, 1, 1, 2]);
  });
});
