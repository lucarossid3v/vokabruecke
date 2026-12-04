import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { initContent, legacyCollection } from "./catalog";
import { extrasSource } from "./test-sources";
import { exportProgress, getDuePairs, importProgress, migrateProgress } from "./progress";
import { reassignLegacy, recordResult } from "./progress";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
});

const V1 = "vokabruecke:progress:v1";
const V2 = "vokabruecke:progress:v2";

// Una voce per ogni forma di id della v1, con i campi facoltativi.
const CASES: [string, string, Record<string, string>][] = [
  ["it-de-base-100", "it-de-extras:it-de-base-100", {}],
  ["it-de-it-100", "it-de-extras:it-de-it-100", { singular: "der Server" }],
  ["frasi/verbi-essere", "it-de-base:verbi-essere", { blank: "bin" }],
  ["casi/pronomi-misti", "it-de-base:pronomi-misti", { blank: "mir", grammarCase: "D" }],
  ["da_ascolto_passivo", "it-de-extras:da_ascolto_passivo", {}],
  ["da_ascolto_passivo/small_talk_it_de", "it-de-extras:da_ascolto_passivo/small_talk_it_de", {}],
  ["dalla_chat", "local:dalla_chat", {}],
  ["old-collection", "legacy:old-collection", {}],
  ["frasi/tolta", "legacy:frasi/tolta", { blank: "x" }],
];

function v1Map(): Record<string, unknown> {
  return Object.fromEntries(
    CASES.map(([levelId, , extra], index) => [
      `${levelId}\ts${index}\tt${index}`,
      { levelId, source: `s${index}`, target: `t${index}`, ...extra, box: index % 6, due: index },
    ]),
  );
}

const expected = CASES.map(([, id, extra], index) => ({
  packId: id.slice(0, id.indexOf(":")),
  collectionId: id.slice(id.indexOf(":") + 1),
  source: `s${index}`,
  target: `t${index}`,
  ...extra,
}));

beforeAll(async () => {
  await initContent([extrasSource("it-de-base", "it-de")]);
});

beforeEach(() => store.clear());

describe("migrazione v1 → v2", () => {
  it("conserva scatole, scadenze e la v1", () => {
    const raw = JSON.stringify(v1Map());
    store.set(V1, raw);
    migrateProgress(legacyCollection);

    expect(store.get(V1)).toBe(raw);
    const entries = Object.values(JSON.parse(store.get(V2)!)) as { box: number; due: number }[];
    expect(entries.map(({ box, due }) => [box, due])).toEqual(
      CASES.map((_, index) => [index % 6, index]),
    );
    expect(getDuePairs(1000, 100)).toEqual(expected);
  });

  it("non si ripete", () => {
    store.set(V1, JSON.stringify(v1Map()));
    store.set(V2, "{}");
    migrateProgress(legacyCollection);
    expect(store.get(V2)).toBe("{}");
  });

  it("senza progressi non scrive niente", () => {
    migrateProgress(legacyCollection);
    expect(store.has(V2)).toBe(false);
  });

  it("una coppia migrata e rigiocata aggiorna la stessa voce", () => {
    store.set(V1, JSON.stringify(v1Map()));
    migrateProgress(legacyCollection);
    const pair = getDuePairs(1000, 1)[0]!;
    recordResult({ reason: "completed", score: 1, mistakes: [], matched: [pair] }, 5000);
    const entries = Object.values(JSON.parse(store.get(V2)!)) as { box: number }[];
    expect(entries).toHaveLength(CASES.length);
    expect(entries[0]!.box).toBe(1);
  });
});

describe("export e import", () => {
  it("restituisce le stesse voci", () => {
    store.set(V1, JSON.stringify(v1Map()));
    migrateProgress(legacyCollection);
    const saved = store.get(V2)!;
    const file = exportProgress();
    store.clear();
    expect(importProgress("﻿" + file, legacyCollection)).toBe(CASES.length);
    expect(JSON.parse(store.get(V2)!)).toEqual(JSON.parse(saved));
  });

  it("accetta il contenuto della v1", () => {
    expect(importProgress(JSON.stringify(v1Map()), legacyCollection)).toBe(CASES.length);
    expect(getDuePairs(1000, 100)).toEqual(expected);
  });

  it("rifiuta un file che non è di progressi", () => {
    for (const text of ["non json", "[]", "{}", '{"format":"altro"}']) {
      expect(importProgress(text, legacyCollection)).toBeNull();
    }
    expect(store.has(V2)).toBe(false);
  });
});

describe("reassignLegacy", () => {
  const entry = (packId: string, collectionId: string, box: number) => ({
    packId,
    collectionId,
    source: "s",
    target: "t",
    box,
    due: 0,
  });
  const key = (e: ReturnType<typeof entry>) => [e.packId, e.collectionId, "s", "t"].join("\t");
  const save = (...entries: ReturnType<typeof entry>[]) =>
    store.set(V2, JSON.stringify(Object.fromEntries(entries.map((e) => [key(e), e]))));
  const saved = () => Object.values(JSON.parse(store.get(V2)!));

  it("sposta le voci ora risolte e lascia le altre", () => {
    save(entry("legacy", "it-de-base-100", 3), entry("legacy", "old-collection", 2));
    expect(reassignLegacy(legacyCollection)).toBe(1);
    expect(saved()).toEqual([
      entry("legacy", "old-collection", 2),
      entry("it-de-extras", "it-de-base-100", 3),
    ]);
  });

  it("non sovrascrive la coppia già presente", () => {
    save(entry("it-de-extras", "it-de-base-100", 5), entry("legacy", "it-de-base-100", 1));
    reassignLegacy(legacyCollection);
    expect(saved()).toEqual([entry("it-de-extras", "it-de-base-100", 5)]);
  });
});
