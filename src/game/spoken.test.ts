import { beforeAll, describe, expect, it } from "vitest";
import { registerLanguages } from "./languages";
import { checkSpoken } from "./spoken";
import type { WordPair } from "./types";

const pair = (target: string, blank?: string): WordPair => ({
  source: "x",
  target,
  blank,
  packId: "spoken-de",
});

beforeAll(() => registerLanguages("spoken-de", { source: "it", target: "de" }));

describe("parole", () => {
  it("tollera un errore ogni otto lettere", () => {
    expect(checkSpoken(["Entschuldigunk"], pair("Entschuldigung")).outcome).toBe("correct");
    expect(checkSpoken(["Hauz"], pair("Haus")).outcome).toBe("wrong");
  });

  it("sceglie l'alternativa migliore del riconoscitore", () => {
    const result = checkSpoken(["Maus", "Haus"], pair("Haus"));
    expect(result).toEqual({ outcome: "correct", heard: "Haus" });
  });

  it("riporta le cifre in parole", () => {
    expect(checkSpoken(["3"], pair("drei")).outcome).toBe("correct");
  });
});

describe("frasi", () => {
  const sentence = pair("Ich gehe heute früh nach Hause", "gehe");

  it("è giusta con tutte le parole e al massimo una in più", () => {
    expect(checkSpoken(["ich gehe heute früh nach Hause"], sentence).outcome).toBe("correct");
    expect(checkSpoken(["also ich gehe heute früh nach Hause"], sentence).outcome).toBe("correct");
  });

  it("è quasi giusta da tre quarti delle parole", () => {
    expect(checkSpoken(["ich gehe heute nach Hause"], sentence).outcome).toBe("partial");
    expect(checkSpoken(["ich gehe"], sentence).outcome).toBe("wrong");
  });
});
