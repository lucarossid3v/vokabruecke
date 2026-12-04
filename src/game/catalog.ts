// Il catalogo dei contenuti: `initContent` carica una volta i pacchetti dalle sorgenti, poi
// le schermate leggono da qui in modo sincrono.

import type { CollectionMeta, GameMode, GlossEntry, WordPair } from "./types";
import type { ContentSource, RawPack } from "./content-source";
import { t } from "../i18n";
import {
  CHAT_WORDS_ID,
  chatPackId,
  chatWordsRaw,
  LOCAL_PACK_ID,
  loadChatWords,
} from "./chat-words";
import { parseCases } from "./cases";
import { parsePairs } from "./collections";
import { activeCourse, courseKey, inActiveCourse } from "./course";
import { shuffle } from "./engine";
import { languagesOf, registerLanguages, resetLanguages } from "./languages";
import { lessonFromFile } from "./lessons";
import { supportsMode } from "./nouns";
import { parsePack, type PackCollection, type PackManifest, type SectionType } from "./pack";
import { parsePassive, passiveNewWords, type PassiveItem } from "./passive";
import { parseReference, referenceTitle, type Block } from "./reference";
import { parseSentences } from "./sentences";

export interface CollectionGroup {
  title: string;
  collections: CollectionMeta[];
}

export interface ReferenceGroup {
  title: string;
  docs: CollectionMeta[];
}

export interface PassiveMeta {
  id: string;
  name: string;
  count: number;
}

export interface Lesson {
  id: string;
  number: number;
  name: string;
  url: string;
}

export interface LessonGroup {
  title: string;
  lessons: Lesson[];
}

export const PASSIVE_WORDS_ID = "da_ascolto_passivo";

type PlayableKind = "words" | "sentences" | "cases" | "passive-words";

// L'id globale è `<pacchetto>:<raccolta>`.
interface Playable {
  packId: string;
  collectionId: string;
  kind: PlayableKind;
  raw: string;
}

interface Listed {
  id: string;
  name: string;
  easy: boolean;
}

export interface LoadedPack {
  manifest: PackManifest;
  imported: boolean;
}

// Raccolta calcolata dalle parole nuove. Senza `name` è quella di tutti i file di un
// pacchetto: il nome si compone leggendolo, nella lingua dell'interfaccia.
interface PassiveWordList {
  id: string;
  name?: string;
  // Titolo del pacchetto, quando lo stesso corso ha più pacchetti con ascolti.
  pack?: string;
}

interface State {
  packs: LoadedPack[];
  playable: Map<string, Playable>;
  words: Map<string, Listed[]>;
  sentences: Map<string, Listed[]>;
  cases: Map<string, Listed[]>;
  reference: Map<string, Listed[]>;
  lessons: Map<string, Lesson[]>;
  documents: Map<string, { name: string; raw: string }>;
  passive: (PassiveMeta & { items: PassiveItem[] })[];
  passiveWords: PassiveWordList[];
  glossCache: Map<string, WordPair[]>;
}

function emptyState(): State {
  return {
    packs: [],
    playable: new Map(),
    words: new Map(),
    sentences: new Map(),
    cases: new Map(),
    reference: new Map(),
    lessons: new Map(),
    documents: new Map(),
    passive: [],
    passiveWords: [],
    glossCache: new Map(),
  };
}

let state = emptyState();

const globalId = (packId: string, collectionId: string): string => `${packId}:${collectionId}`;

// Gli elenchi mostrano solo i pacchetti del corso attivo.
const inCourse = ({ id }: { id: string }): boolean => inActiveCourse(id.slice(0, id.indexOf(":")));

// La raccolta delle parole della chat di un corso: un "pacchetto" locale senza manifest.
const CHAT_COLLECTION = new RegExp(`^(${LOCAL_PACK_ID}(?:-[a-z]+-[a-z]+)?):${CHAT_WORDS_ID}$`);

// I gruppi con lo stesso titolo di pacchetti diversi si uniscono.
function groupOf<T>(groups: Map<string, T[]>, title: string): T[] {
  let group = groups.get(title);
  if (!group) {
    group = [];
    groups.set(title, group);
  }
  return group;
}

function addPlayable(
  packId: string,
  collectionId: string,
  kind: PlayableKind,
  raw: string,
): string {
  const id = globalId(packId, collectionId);
  state.playable.set(id, { packId, collectionId, kind, raw });
  return id;
}

function addCollection(
  packId: string,
  type: SectionType,
  groupTitle: string,
  collection: PackCollection,
  raw: RawPack,
): void {
  const id = globalId(packId, collection.id);
  if (type === "lessons") {
    const lessons = groupOf(state.lessons, groupTitle);
    const { number, name } = lessonFromFile(collection.id, lessons.length + 1);
    const url = raw.urls.get(collection.file)!;
    lessons.push({ id, number, name: collection.title ?? name, url });
    return;
  }
  const content = raw.text.get(collection.file)!;
  const name = collection.title ?? referenceTitle(content, collection.id);
  if (type === "passive") {
    const items = parsePassive(content, collection.file);
    const count = items.filter((item) => item.type === "line").length;
    state.passive.push({ id, name, count, items });
    return;
  }
  const listed: Listed = { id, name, easy: collection.difficulty === "easy" };
  if (type === "reference") {
    state.documents.set(id, { name, raw: content });
    groupOf(state.reference, groupTitle).push(listed);
    return;
  }
  addPlayable(packId, collection.id, type, content);
  groupOf(state[type], groupTitle).push(listed);
}

// Raccolte calcolate dalle "Parole nuove" dell'ascolto passivo di un pacchetto: prima tutti
// i file, poi una per file.
function addPassiveWords(pack: PackManifest, severalPacks: boolean): void {
  const prefix = `${pack.id}:`;
  const lists = state.passive.filter((list) => list.id.startsWith(prefix));
  const add = (
    collectionId: string,
    label: Omit<PassiveWordList, "id">,
    items: PassiveItem[][],
  ): void => {
    const words = passiveNewWords(items);
    if (words.length === 0) {
      return;
    }
    const raw = words.map(({ source, target }) => `${source};${target}`).join("\n");
    const id = addPlayable(pack.id, collectionId, "passive-words", raw);
    state.passiveWords.push({ id, ...label });
  };
  add(
    PASSIVE_WORDS_ID,
    severalPacks ? { pack: pack.title } : {},
    lists.map((list) => list.items),
  );
  for (const list of lists) {
    add(`${PASSIVE_WORDS_ID}/${list.id.slice(prefix.length)}`, { name: list.name }, [list.items]);
  }
}

// Si può richiamare (dopo un import): sostituisce tutto il catalogo. I pacchetti non validi
// si saltano e i loro errori tornano al chiamante.
export async function initContent(sources: ContentSource[]): Promise<string[]> {
  const raws = (await Promise.all(sources.map((source) => source.loadPacks()))).flat();
  const errors: string[] = [];
  const packs: { pack: PackManifest; raw: RawPack }[] = [];
  const seen = new Set<string>();
  for (const raw of raws) {
    const result = parsePack(raw.manifest, new Set([...raw.text.keys(), ...raw.urls.keys()]));
    if (!result.ok) {
      errors.push(...result.errors.map((error) => `${raw.origin}: ${error}`));
    } else if (seen.has(result.pack.id)) {
      errors.push(`${raw.origin}: pacchetto doppio (${result.pack.id})`);
    } else {
      seen.add(result.pack.id);
      packs.push({ pack: result.pack, raw });
    }
  }

  state = emptyState();
  state.packs = packs.map(({ pack, raw }) => ({ manifest: pack, imported: raw.imported === true }));
  resetLanguages();
  for (const { pack, raw } of packs) {
    registerLanguages(pack.id, { source: pack.sourceLang, target: pack.targetLang });
    for (const section of pack.sections) {
      for (const group of section.groups) {
        for (const collection of group.collections) {
          addCollection(pack.id, section.type, group.title, collection, raw);
        }
      }
    }
  }
  const withPassive = packs.filter(({ pack }) => pack.sections.some((s) => s.type === "passive"));
  const courseOfPack = (pack: PackManifest): string =>
    courseKey({ source: pack.sourceLang, target: pack.targetLang });
  for (const { pack } of withPassive) {
    const sameCourse = withPassive.filter(
      (other) => courseOfPack(other.pack) === courseOfPack(pack),
    );
    addPassiveWords(pack, sameCourse.length > 1);
  }
  for (const error of errors) {
    console.warn(`Pacchetto ignorato: ${error}`);
  }
  return errors;
}

export const loadedPacks = (): LoadedPack[] => state.packs;

function groups(source: Map<string, Listed[]>, easy = false): CollectionGroup[] {
  return [...source]
    .map(([title, listed]) => ({
      title,
      collections: listed
        .filter((entry) => entry.easy === easy && inCourse(entry))
        .map(({ id, name }) => ({ id, name })),
    }))
    .filter((group) => group.collections.length > 0);
}

export const wordGroups = (): CollectionGroup[] => groups(state.words);
// `easy` sceglie la versione facile o quella normale.
export const sentenceGroups = (easy: boolean): CollectionGroup[] => groups(state.sentences, easy);
export const caseGroups = (): CollectionGroup[] => groups(state.cases);

export function referenceGroups(): ReferenceGroup[] {
  return groups(state.reference).map(({ title, collections }) => ({ title, docs: collections }));
}

export function loadReference(id: string): { name: string; blocks: Block[] } | undefined {
  const entry = state.documents.get(id);
  return entry ? { name: entry.name, blocks: parseReference(entry.raw) } : undefined;
}

export function lessonGroups(): LessonGroup[] {
  return [...state.lessons]
    .map(([title, lessons]) => ({ title, lessons: lessons.filter(inCourse) }))
    .filter((group) => group.lessons.length > 0);
}

export function passiveLists(): PassiveMeta[] {
  return state.passive.filter(inCourse).map(({ id, name, count }) => ({ id, name, count }));
}

export function loadPassive(id: string): PassiveItem[] | undefined {
  return state.passive.find((list) => list.id === id)?.items;
}

export const passiveWordCollections = (): CollectionMeta[] =>
  state.passiveWords.filter(inCourse).map(({ id, name, pack }) => ({
    id,
    name: name ?? (pack ? t("menu.allFilesOfPack", { pack }) : t("menu.allFiles")),
  }));

// Parole salvate dalla chat (localStorage): si leggono a ogni richiesta, non da un file.
export function chatWordCollections(): CollectionMeta[] {
  const course = activeCourse();
  return loadChatWords(course).length > 0
    ? [{ id: globalId(chatPackId(course), CHAT_WORDS_ID), name: t("menu.savedWords") }]
    : [];
}

function parsePlayable({ packId, collectionId, kind, raw }: Playable): WordPair[] {
  const pairs =
    kind === "sentences"
      ? parseSentences(raw, collectionId)
      : kind === "cases"
        ? parseCases(raw, collectionId)
        : parsePairs(raw, collectionId, undefined, languagesOf(packId));
  return pairs.map((pair) => ({ ...pair, packId }));
}

export function loadCollection(id: string): WordPair[] {
  const chat = CHAT_COLLECTION.exec(id);
  if (chat) {
    const packId = chat[1]!;
    return parsePlayable({
      packId,
      collectionId: CHAT_WORDS_ID,
      kind: "words",
      raw: chatWordsRaw(languagesOf(packId)),
    });
  }
  const playable = state.playable.get(id);
  if (!playable) {
    throw new Error(`Raccolta non trovata: ${id}`);
  }
  return parsePlayable(playable);
}

// Vero se almeno una raccolta ha una coppia giocabile nella modalità: il menu disabilita le
// modalità senza contenuti (oggi i Plurali).
export function hasPlayablePairs(mode: GameMode): boolean {
  const ids = [
    ...[...state.playable.keys()].filter((id) => inCourse({ id })),
    ...chatWordCollections().map(({ id }) => id),
  ];
  return ids.some((id) => loadCollection(id).some((pair) => supportsMode(mode, pair)));
}

export const QUICK_GAME_PAIRS = 25;

// Quick game: `count` coppie a caso da tutte le raccolte di parole dell'Abbinamento
// (file, "Da Ascolto passivo" per file, "Parole salvate"). Si ricalcola a ogni chiamata.
// I doppioni sulla lingua d'arrivo si scartano, per non avere tessere uguali sul tabellone.
export function quickGamePairs(count = QUICK_GAME_PAIRS): WordPair[] {
  const ids = [
    ...wordGroups().flatMap((group) => group.collections.map(({ id }) => id)),
    ...passiveWordCollections()
      .map(({ id }) => id)
      .filter((id) => state.playable.get(id)!.collectionId !== PASSIVE_WORDS_ID),
    ...chatWordCollections().map(({ id }) => id),
  ];
  const seen = new Set<string>();
  const pool: WordPair[] = [];
  for (const id of ids) {
    for (const pair of loadCollection(id)) {
      const key = pair.target.toLowerCase();
      if (!seen.has(key) && supportsMode("match", pair)) {
        seen.add(key);
        pool.push(pair);
      }
    }
  }
  return shuffle(pool).slice(0, count);
}

// Dove sono finite le raccolte coi nomi usati nei progressi v1 (`frasi/<file>`, `casi/<file>`,
// `<file>` per le parole, `da_ascolto_passivo/<file>`, `dalla_chat`). Quelle che nessun
// pacchetto ha più restano sotto `legacy`, per poterle riassegnare dopo un import.
export function legacyCollection(oldId: string): { packId: string; collectionId: string } {
  if (oldId === CHAT_WORDS_ID) {
    return { packId: LOCAL_PACK_ID, collectionId: oldId };
  }
  const prefixed = /^(frasi|casi)\/(.+)$/.exec(oldId);
  const kinds: PlayableKind[] = prefixed
    ? [prefixed[1] === "frasi" ? "sentences" : "cases"]
    : ["words", "passive-words"];
  const collectionId = prefixed ? prefixed[2]! : oldId;
  const found = [...state.playable.values()].find(
    (playable) => playable.collectionId === collectionId && kinds.includes(playable.kind),
  );
  return found ? { packId: found.packId, collectionId } : { packId: "legacy", collectionId: oldId };
}

// Il glossario non è salvato nei progressi: per le coppie del ripasso del giorno
// si rilegge dal file delle frasi.
export function glossFor(pair: WordPair): GlossEntry[] {
  if (pair.gloss) {
    return pair.gloss;
  }
  if (!pair.blank || !pair.packId || !pair.collectionId) {
    return [];
  }
  const id = globalId(pair.packId, pair.collectionId);
  if (state.playable.get(id)?.kind !== "sentences") {
    return [];
  }
  let pairs = state.glossCache.get(id);
  if (!pairs) {
    pairs = loadCollection(id);
    state.glossCache.set(id, pairs);
  }
  return pairs.find((candidate) => candidate.source === pair.source)?.gloss ?? [];
}
