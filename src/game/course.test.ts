import { beforeEach, describe, expect, it, vi } from "vitest";
import { setLocale } from "../i18n";
import { loadChatWords, saveChatWords } from "./chat-words";
import { activeCourse, availableCourses, inActiveCourse, setActiveCourse } from "./course";
import { languagesOf, registerLanguages, resetLanguages } from "./languages";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
});

const IT_DE = { source: "it", target: "de" };
const EN_ES = { source: "en", target: "es" };

beforeEach(() => {
  store.clear();
  resetLanguages();
  setLocale("it");
  registerLanguages("a", IT_DE);
  registerLanguages("b", { source: "en-GB", target: "es" });
  registerLanguages("c", { source: "it", target: "de-CH" });
});

describe("corso attivo", () => {
  it("unisce le regioni e ripiega sul primo", () => {
    expect(availableCourses()).toEqual([IT_DE, EN_ES]);
    expect(activeCourse()).toEqual(IT_DE);
    setActiveCourse(EN_ES);
    expect(activeCourse()).toEqual(EN_ES);
    expect(inActiveCourse("b")).toBe(true);
    expect(inActiveCourse("a")).toBe(false);
    expect(inActiveCourse("legacy")).toBe(false);
  });

  it("senza scelta salvata parte dalla lingua dell'interfaccia", () => {
    setLocale("en");
    expect(activeCourse()).toEqual(EN_ES);
    setActiveCourse(IT_DE);
    expect(activeCourse()).toEqual(IT_DE);
  });

  it("ricorda le lingue di un pacchetto eliminato", () => {
    resetLanguages();
    expect(languagesOf("b")).toEqual({ source: "en-GB", target: "es" });
    expect(languagesOf("local-en-es")).toEqual(EN_ES);
    expect(availableCourses()).toEqual([]);
  });
});

describe("parole della chat", () => {
  it("legge le voci vecchie come IT→DE e separa i corsi", () => {
    store.set("vokabruecke:chat-words:v1", JSON.stringify([{ it: "casa", de: "das Haus" }]));
    expect(loadChatWords(IT_DE)).toEqual([{ source: "casa", target: "das Haus" }]);
    expect(saveChatWords([{ source: "house", target: "la casa" }], EN_ES)).toBe(1);
    expect(loadChatWords(EN_ES)).toEqual([{ source: "house", target: "la casa" }]);
    expect(loadChatWords(IT_DE)).toHaveLength(1);
  });
});
