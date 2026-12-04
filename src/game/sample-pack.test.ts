import { describe, expect, it, vi } from "vitest";
import {
  initContent,
  loadCollection,
  passiveWordCollections,
  sentenceGroups,
  wordGroups,
} from "./catalog";
import { setActiveCourse } from "./course";
import { supportsMode } from "./nouns";
import { validatePack } from "./pack-validate";
import { extrasPack } from "./test-sources";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
});

describe("pacchetto en-es-sample", () => {
  it("si carica senza righe scartate", () => {
    const result = validatePack(extrasPack("en-es"));
    expect(result.ok && result.warnings).toEqual([]);
    expect(result.ok && result.counts).toEqual({ words: 40, sentences: 20, passive: 17 });
  });

  it("si gioca nelle sole modalità generiche", async () => {
    await initContent([{ loadPacks: async () => [extrasPack("en-es")] }]);
    setActiveCourse({ source: "en", target: "es" });
    const ids = [...wordGroups(), ...sentenceGroups(false), ...sentenceGroups(true)].flatMap(
      (group) => group.collections.map(({ id }) => id),
    );
    expect(ids).toHaveLength(4);
    expect(passiveWordCollections()).not.toHaveLength(0);
    const pairs = ids.flatMap(loadCollection);
    for (const mode of ["match", "typing", "listening", "cloze", "speaking"] as const) {
      expect(pairs.some((pair) => supportsMode(mode, pair))).toBe(true);
    }
    for (const mode of ["articles", "plurals", "cases"] as const) {
      expect(pairs.some((pair) => supportsMode(mode, pair))).toBe(false);
    }
  });
});
