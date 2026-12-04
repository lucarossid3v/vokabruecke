import { beforeAll, describe, expect, it } from "vitest";
import { acceptedAnswers, checkCloze, checkPlural, checkTyped } from "./answers";
import { registerLanguages } from "./languages";
import type { WordPair } from "./types";

const pair = (target: string, extra: Partial<WordPair> = {}): WordPair => ({
  source: "x",
  target,
  packId: "answers-de",
  ...extra,
});

beforeAll(() => registerLanguages("answers-de", { source: "it", target: "de" }));

describe("checkTyped", () => {
  it("ignora maiuscole e spazi e accetta ae e ss per ä e ß", () => {
    expect(checkTyped("  die   STRASSE ", pair("die Straße"))).toBe("correct");
    expect(checkTyped("der kaese", pair("der Käse"))).toBe("correct");
  });

  it("accetta le varianti tra parentesi e le alternative con la barra", () => {
    expect(acceptedAnswers("(sich) freuen", "answers-de")).toEqual(
      expect.arrayContaining(["freuen", "sich freuen"]),
    );
    expect(checkTyped("tschuess", pair("Tschüss / Ade"))).toBe("correct");
    expect(checkTyped("ade", pair("Tschüss / Ade"))).toBe("correct");
  });

  it("segna come quasi giusto il sostantivo senza il suo articolo", () => {
    expect(checkTyped("Tisch", pair("der Tisch"))).toBe("partial");
    expect(checkTyped("die Tisch", pair("der Tisch"))).toBe("partial");
    expect(checkTyped("Stuhl", pair("der Tisch"))).toBe("wrong");
    expect(checkTyped("   ", pair("der Tisch"))).toBe("wrong");
  });
});

describe("checkPlural", () => {
  it("l'articolo si può omettere ma non sostituire", () => {
    expect(checkPlural("die Tische", pair("die Tische"))).toBe("correct");
    expect(checkPlural("tische", pair("die Tische"))).toBe("correct");
    expect(checkPlural("der Tische", pair("die Tische"))).toBe("wrong");
  });
});

describe("checkCloze", () => {
  it("confronta solo la parola mancante", () => {
    const sentence = pair("Ich möchte zahlen.", { blank: "möchte" });
    expect(checkCloze("Moechte", sentence)).toBe("correct");
    expect(checkCloze("mochte", sentence)).toBe("wrong");
    expect(checkCloze("", sentence)).toBe("wrong");
  });
});
