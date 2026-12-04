// Parole salvate dalla chat: restano in localStorage (per browser e per origine) e formano la
// raccolta "Dalla chat" (`CHAT_WORDS_ID`) del loro corso, giocabile dalle modalità di parole.

import { courseKey, type Course } from "./course";

export interface ChatWord {
  // Nella lingua di partenza e in quella d'arrivo.
  source: string;
  target: string;
}

type StoredWord = ChatWord & { sourceLang: string; targetLang: string };

export const CHAT_WORDS_ID = "dalla_chat";
export const LOCAL_PACK_ID = "local";

const STORAGE_KEY = "vokabruecke:chat-words:v1";

// Il "pacchetto" locale del corso. IT→DE resta `local`, per non perdere i progressi.
export function chatPackId(course: Course): string {
  const key = courseKey(course);
  return key === "it-de" ? LOCAL_PACK_ID : `${LOCAL_PACK_ID}-${key}`;
}

// Le voci senza lingue (`{it, de}`) sono IT→DE.
function toStored(word: unknown): StoredWord | null {
  const raw = (word ?? {}) as Record<string, unknown>;
  const legacy = typeof raw.it === "string" && typeof raw.de === "string";
  const source = legacy ? raw.it : raw.source;
  const target = legacy ? raw.de : raw.target;
  const sourceLang = legacy ? "it" : raw.sourceLang;
  const targetLang = legacy ? "de" : raw.targetLang;
  return typeof source === "string" &&
    typeof target === "string" &&
    typeof sourceLang === "string" &&
    typeof targetLang === "string" &&
    source &&
    target
    ? { source, target, sourceLang, targetLang }
    : null;
}

function loadAll(): StoredWord[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.flatMap((word) => toStored(word) ?? []) : [];
  } catch {
    return [];
  }
}

const inCourse = (word: StoredWord, course: Course): boolean =>
  courseKey({ source: word.sourceLang, target: word.targetLang }) === courseKey(course);

export function loadChatWords(course: Course): ChatWord[] {
  return loadAll()
    .filter((word) => inCourse(word, course))
    .map(({ source, target }) => ({ source, target }));
}

// Aggiunge le parole nuove (doppioni sulla lingua d'arrivo scartati). Restituisce quante
// ne ha salvate.
export function saveChatWords(words: ChatWord[], course: Course): number {
  const saved = loadAll();
  const seen = new Set(
    saved.filter((word) => inCourse(word, course)).map((word) => word.target.toLowerCase()),
  );
  let added = 0;
  for (const word of words) {
    const source = word.source.trim();
    const target = word.target.trim();
    if (source && target && !seen.has(target.toLowerCase())) {
      seen.add(target.toLowerCase());
      saved.push({ source, target, sourceLang: course.source, targetLang: course.target });
      added++;
    }
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  } catch {
    return 0;
  }
  return added;
}

// Righe `partenza;arrivo`, come le raccolte di parole dei pacchetti.
export function chatWordsRaw(course: Course): string {
  return loadChatWords(course)
    .map(({ source, target }) => `${source.replaceAll(";", ",")};${target.replaceAll(";", ",")}`)
    .join("\n");
}
