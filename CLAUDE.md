# CLAUDE.md

Guidance for Claude Code (claude.ai/code), and a map of the code for contributors.

## Project

**Vokabrücke** is an open source, web-based vocabulary game for any pair of languages, written in
**TypeScript** (Vite `vanilla-ts` template, ESLint flat config, Prettier). Technical name
`vokabruecke` (no umlaut) for npm and `localStorage`. No backend, no accounts: data stays on the
device. Mobile first: touch targets of at least 44px, no hover or drag.

Rules:

- No personal or third-party content in this repository (`npm run check:public` guards the obvious
  cases). Content must be original or generated, with a stated license.
- Language is data (profiles), not code.
- Code comments are currently in Italian; new documentation is in English.

## Commands

- `npm run dev` — Vite dev server
- `npm run build` — type check (`tsc`) and production build
- `npm run lint` — ESLint
- `npm run test` — Vitest (`src/**/*.test.ts`)
- `npm run format` — Prettier
- `npm run pack -- <folder> [output.zip]` — zip a content pack (`scripts/zip-pack.mjs`)
- `npm run validate-pack -- <folder|zip> [--lang it] [--strict]` — the app's validator on the command
  line (`scripts/validate-pack.mjs`, loads the sources with Vite's `runnerImport`)
- `npm run check:public` — no private addresses, emails or `.env` files in tracked files
- `npm run check:ollama [-- --full] [-- --origin <url>]` — checks the optional Ollama setup

CI (`.github/workflows/ci.yml`) runs lint, format check, tests, build, `validate-pack --strict` on
every pack and `check:public`. `pages.yml` deploys `main` to GitHub Pages.

## Code layout

- `src/game/` — engine (`engine.ts`), types (`types.ts`), content (`pack.ts`, `content-source.ts`,
  `catalog.ts`, parsers), pack languages (`languages.ts`), active course (`course.ts`), speech
  (`speech.ts`), recognition (`recognition.ts`)
- `src/screens/` — menu, game screens, end screen; `icons.ts`, `controls.ts` and `quiz-ui.ts` are
  shared
- `src/i18n/` — interface dictionaries
- `packs/` built-in packs, `extras/` installable packs, `templates/prompts/` AI prompts
- `public/` static assets, `index.html` entry point

**Language profiles** (`src/game/profiles/`): everything that depends on a language is a field of
`LanguageProfile` (`types.ts`): voice and recognition (`speechLang`, `phononModel`), normalisation
(`foldings`, `stripMarks`; `normalize` in `src/game/normalize.ts`), articles, spoken numbers, special
keys, plural marker, `gender`/`plural`/`cases` (only `de`) and `chat`. Profiles exist for `de`, `it`,
`en`, `es`, `fr`; other languages use a generic profile (case and spaces only). The engine derives the
profile from the pair (`profilesOf(pair.packId)`): no language is hard coded. Adding a language is one
profile file. Grammar modes for other languages: add the feature to the profile (`parseCases` uses
only the German rules today).

**Active course** (`src/game/course.ts`): the language pair (primary subtags) chosen on the home
screen, with a selector only if the packs offer more than one (`localStorage`, `vokabruecke:course`).
Without a saved choice the first course starting from the interface language wins. Catalogue, daily
review, quick game, passive listening, reference and chat show the active course only. Languages of
seen packs are kept in `vokabruecke:pack-languages:v1`, so pairs of a deleted pack do not move to
another course; `legacy` and `local` are IT→DE, chat words of other courses live under
`local-<source>-<target>`.

## Content packs

All content lives in packs with a `manifest.json` (id, BCP-47 languages, license, sections, menu
groups); format in `docs/pack-format.md`. **Adding a file requires its manifest entry.** Menu groups
and titles come from the manifest, never from file prefixes or code.

- Built-in: `packs/it-de-starter/` and `packs/en-de-starter/` (A1, CC BY-SA 4.0), loaded by
  `src/game/builtin-packs.ts` with `import()` in a separate chunk. Every mode has something to play
  (checked by `pack.test.ts`).
- Installable (`extras/`, not bundled): `it-de`, `it-de-base`, `en-es`. The `extraPacks` plugin in
  `vite.config.ts` generates `packs/<id>.zip` and `packs/available.json` (on the fly in dev).
- Imported: `.zip` read by `readPackZip` (`pack-zip.ts`, `fflate`), checked by `validatePack`
  (`pack-validate.ts`: blocking errors, discarded lines with file and line), stored as is in
  IndexedDB (`pack-store.ts`, db `vokabruecke`), loaded by `importedSource`. Same id replaces; ids of
  built-in packs are rejected. Deleting a pack keeps its progress.
- Catalogue (`catalog.ts`): `reloadContent` (`content.ts`) loads and validates all packs before the
  first menu and after every import or delete, and reassigns `legacy` progress
  (`reassignLegacy`); screens then read synchronously (`sentenceGroups`, `loadCollection`, …).
  Collection id is `<pack>:<file name>`; a `WordPair` carries `packId` and `collectionId` (file name).
- File parsers take a `LineWarn` (`warn.ts`: line and reason), console by default. Tests load the
  `extras/` packs with `test-sources.ts`.

File formats and parser rules (a bad line is discarded with a warning):

- `sentences` — `source;target;word to fill in[;glossary]`. The word must appear whole in the target
  sentence (`parseSentences`). Glossary: `term=translation|…` (2-4 content words, inflected forms with
  the infinitive in parentheses, separable verbs split by `…`); each term must appear whole
  (`parseGloss`). It is shown after the answer (`glossFor` in `catalog.ts`, which re-reads it from the
  file during the daily review because progress does not store it). `_easy` files are the easy
  version, marked `"difficulty": "easy"` in the manifest.
- `cases` — `source;target;form;case;reason` with case N/A/D (no genitive). `parseCases` discards
  lines where the form does not appear whole or does not exist in that case. A sentence appears once
  per file (Leitner key is pack+collection+source+target).
- `reference` — one `.md` per topic, first `# title` is its name; reduced Markdown parsed by
  `parseReference`. Screens in `src/screens/reference.ts`.
- `lessons` — PDF (`NN_<title>.pdf`), shown as "Lessons" inside Reference, only if there is one. The
  viewer (`pdf-viewer.ts`) draws pages on `<canvas>` with pdf.js (lazy `import()`, pages rendered when
  visible), because an `<iframe>` does not show PDFs on Chrome Android and shows one page on iOS. Zoom
  1/1.5/2/3×, page indicator, full screen (`requestFullscreen`, or an overlay on iPhone).
- `passive_listen` — `target;source`, one pair per line, first line `Target;Source` ignored. Lines
  `— title —` are section headings (shown, never read or selected). `;` never appears in the text.
  `parsePassive` discards lines without a translation.

## Game modes

The menu (`src/screens/menu.ts`) has two steps. Home lists the modes, each with a description and the
number of pairs due; unavailable ones (no speech synthesis or recognition) and those with no suitable
collection or due pair (`hasPlayablePairs`) stay visible but disabled. A mode screen has "Daily
review", only the options of that mode and the collection list. Choices stay in memory while the page
is open; after a game, "Menu" returns to the same mode screen (`showMenu(notice, mode)` in
`src/main.ts`).

`GameOptions` (`src/game/types.ts`) `mode`: `match` (`screens/game.ts`), `articles`
(`screens/articles.ts`), `typing` (`screens/typing.ts`), `listening` (`screens/listening.ts`),
`plurals` and `cloze` (variants of `screens/typing.ts`), `speaking` (`screens/speaking.ts`), `cases`
(`screens/cases.ts`). All except `match` are card quizzes (`quiz.ts`): rounds of 20 pairs, a wrong
answer re-queues the pair 3 positions later, the round ends when all are solved. `supportsMode`
(`nouns.ts`) keeps word modes and sentence modes (`WordPair.blank`) apart.

- **Match**: direction forward / backward / mixed; each `Tile` has `side` and `lang`, speech always
  uses the target-language tile. A correct pair stays green and untouchable for 2.5 s
  (`MATCH_HOLD_MS`) without blocking the board, and the target is read twice (`speakTwice`). Score and
  streak update on touch (`attemptMatch`), tiles are removed later (`clearMatch`). Options: repeat
  found pairs; against the clock (90 s, forces repetition, +2 bonus from a streak of 3); similar words;
  only the last N pairs of a collection; **Quick game** (25 random pairs from all word collections,
  duplicates on the target removed, `quickGamePairs`).
- **Similar words** (`similarity.ts`, match and listening): `pairSimilarity` compares target
  (Levenshtein, same start/end/article) and, with less weight, source. Boards and refills take the most
  similar pairs (`takeSimilar`), distractors the most similar to the answer. Above 400 candidates a
  random sample is scored.
- **Der/Die/Das**: only nouns with a clean article (`parseNoun`: no plurals, parentheses or `/`).
- **Typing** (`answers.ts`): always source → target. Case and spaces ignored, ä/ö/ü/ß = ae/oe/ue/ss,
  parenthesised variants and `/` alternatives accepted. Right noun with missing or wrong article is
  `partial` (0 points, counts as an error). The input keeps focus so the keyboard stays open.
- **Sentences** (`cloze`): target sentence with a gap (`maskSentence`) plus translation, type the
  missing word (`checkCloze`). Then the sentence is read aloud, "Listen" and "Copy"
  (`clipboard.ts`, with an http fallback) are enabled; advancing is always by tap.
- **Plurals**: type the plural of a singular (`die` optional, `checkPlural`). `(plural)` lines are
  paired with their singular by **position** (`pluralSingular` in `nouns.ts`, called by `parsePairs`),
  setting `WordPair.singular`; only clean singular+plural pairs are playable. The singular is also
  stored in progress.
- **Listening** (`listening.ts`): hear the target word (normal or slow), pick the translation among 4
  (`buildChoices`, distractors from the same collection, never equal to the answer). Always tap to
  advance: on iOS speech starts only from a user gesture. Disabled without `speechSynthesis`.
- **Speaking** (`recognition.ts`, `spoken.ts`): Web Speech API. It transcribes, it does not grade
  pronunciation. Safari (`webkitSpeechRecognition`) often gives no final result: `listen` asks for
  interim results, keeps the last one and closes after 1.2 s of silence, reuses one recogniser in
  `continuous` mode (non-continuous works only the first time on iPhone) and keeps the microphone
  stream open with `getUserMedia` while in Speaking (`releaseMic` on exit). `?debug` in the URL shows
  the recogniser event log. Audio goes through Google servers on Chrome Android; not available on
  Firefox; needs HTTPS and microphone permission. `checkSpoken` normalises like typing, turns digits
  0-20 into words, tries every alternative, tolerates 1 error per 8 letters; sentences are compared
  word by word (`correct` with all words and at most one extra, `partial` from 75%). Up to 3 attempts;
  after the first, "I said it right" overrides. Silence or errors consume no attempt. Leitner only goes
  up (`recordResult(..., { demote: false })`). Stop speech synthesis before opening the microphone.
- **Cases** (`cases.ts`): sentence with a gap on an article or pronoun, buttons with the possible forms
  (`caseChoices`). Afterwards: sentence read aloud, case and reason, "Listen" repeats the solved
  sentence (not `currentPair`, which is already the next card). Cases pairs only appear here and in
  Speaking.
- **Daily review** (Leitner, `progress.ts`): box 0-5 with intervals 0, 1, 3, 7, 14, 30 days, in
  `localStorage` (`vokabruecke:progress:v2`, keyed by `packId`, `collectionId`, source, target). The v1
  data is converted once (`migrateProgress` + `legacyCollection`) and **not deleted**; unknown
  collections stay under `legacy` until a pack that has them is imported. Correct without errors: up
  one box; wrong: back to 0. Shared across modes; up to 20 due pairs per review. `localStorage` is per
  origin. Settings exports and imports JSON (`exportProgress`/`importProgress`, the file wins).
- **Replay mistakes**: after a game; does not update progress.

## Study section (not game modes: no review, no progress)

- **Passive listening** (`screens/passive.ts`, `game/passive.ts`): pick a file, then lines with
  checkboxes, "Listen to all" / "selected (N)", section checkboxes. Each line is read target → source
  → target (pauses 0.6, 0.6, 1.5 s), options "target only" and "random". Sticky player with back,
  pause, next, stop. The loop is cancelled with a `ticket`; `speak` has `untilEnd` with a safety
  timeout. Screen Wake Lock while listening. Disabled without speech synthesis.
  Lines under "new words" headings form the word collections "From passive listening"
  (`passiveNewWords`, `passiveWordCollections`): an "all files" one plus one per file, computed per
  pack, duplicates on the target removed; progress is per collection.
- **Reference**: reference sheets and lessons of the active course.
- **Chat** (optional, Ollama): see below.
- **Packs** (`screens/packs.ts`): "Available" (from `packs/available.json`, tap to install or update),
  "Imported" (export, delete with confirmation), import a `.zip` with a report before saving,
  "Built-in". Asks `navigator.storage.persist()` on first import; on iOS Safari suggests adding the app
  to the Home screen (which has separate storage).

## Creating content with an AI

Prompts (English only) in `templates/prompts/`, one per type; `src/game/prompts.ts` fills the
placeholders with profile rules (`cases` only towards German). `screens/create.ts` copies the prompt
and turns the pasted answer into a collection of the personal pack `mine-<source>-<target>`
(`pack-builder.ts`: code fences removed, same name and type replaces); report and save are shared with
Packs (`screens/pack-report.ts`). User guide `docs/creating-packs.md`, example `docs/example-pack/` (a
test requires no warnings), skill `.claude/skills/create-pack`. If a section format changes, update
prompt, example and guide.

## Interface language

All interface text is in `src/i18n/`: `en.ts` is the reference, `it.ts` has the same shape (a missing
key is a `tsc` error; `i18n.test.ts` checks placeholders and empty strings). **No text in screens**:
use `t("section.key", params)` and `tn("section.key", count)` at render time, never in module
constants; a new key goes in every dictionary. Language from `navigator.languages` (fallback English)
or Settings (`vokabruecke:locale`); `applyLocale()` sets `<html lang>`. Use `formatDate`,
`formatNumber`, `compareText`. Import errors and parser warnings are translated (tests comparing them
call `setLocale("it")`). Chat prompts (course language) and pack contents do not follow the interface.
Guide: `docs/translating.md`.

## Optional local features via Ollama

Both are off by default, read by `vite.config.ts` for `dev` and `build` from environment variables or
`.env.local` (no `VITE_` prefix). They work only when the page is served over http from `localhost` or
a private network address; over HTTPS, or if Ollama does not answer, the app behaves as without them.

- **Phonon voice**: `enable_phonon_vocal_synthesis=true`,
  `ollama_audio_speak_endpoint=localhost:11434` (`http://` is added), `ollama pull phonon:40m-de`.
  `speak(text, lang)` (`speech.ts`; `speakTarget(pair)`) calls `POST /v1/audio/speech` for languages
  with a `phononModel` (today German): `pcm` 24 kHz plus a WAV header, slow voice via `playbackRate`,
  in-memory cache. With endpoint `localhost` and a page opened from another device, the page host is
  used. Screens stop speech with `stopSpeech()`, never `speechSynthesis.cancel()`.
- **Chat**: `enable_ollama_chat=true`, `ollama_chat_model` (default `gemma3:12b`). The "Chat" row
  appears only if the target profile has `chat` and `checkChatAvailable` (`ollama.ts`) finds the model
  in `/api/tags`. The microphone needs a secure context (`localhost`).

To reach Ollama from another device it must be exposed and accept the origin (`OLLAMA_HOST`,
`OLLAMA_ORIGINS`). Ollama has no authentication: anyone on that network can use it.

**Chat internals** (`screens/chat.ts`, `game/chat.ts`, `game/ollama.ts`, `game/chat-words.ts`):

- Prompts live in the profiles: `profiles/chat-de.ts` (in German) and `profiles/chat-common.ts`
  (`it`, `en`, `es`, `fr`: English instructions, persona and examples in the target language). A
  prompt written in the target language, with a persona and one example per level, was needed for
  local models to react to what the user writes. Level A0/A1/A2 (`LEVEL_RULES`).
- Free conversation (optional topic, else `randomTopic`) or scenarios with a fixed role.
- Each turn: reply (`nextReply`, shown immediately), then correction (`checkSentence`, JSON
  `{corrected}`, no explanation because local models often got it wrong; equal sentences up to ß/ss,
  case and punctuation are dropped by `sameSentence`; `asText` drops the string `"null"`).
- Translate (cached) and Listen per message; the microphone fills the field without sending.
- "New words": up to 8, saved in `localStorage` (`vokabruecke:chat-words:v1`) as the collection
  "Saved words" (`chatWordCollections`).
- **Help** tab: a second chat in the source language with its own history, sees the last 6 messages,
  returns a short answer and up to 5 terms that can be inserted in the conversation.
- **Source text** (free conversation only): `.txt`/`.md` file or pasted text, `prepareSource` (BOM,
  `\u0000`, cut at `MAX_SOURCE_CHARS` 3000); kept in memory only.
- Download the conversation as `.txt` (`conversationToText`, BOM).
- **Performance**: every request (`chatRequest`) uses the same `num_ctx` (`CHAT_NUM_CTX` 4096),
  because Ollama reloads the model when it changes, and a `num_predict` per kind. Requests never run
  in parallel; history is capped at 8 messages (6 for Help). `think: false` only for `qwen3*` models.

## Settings and theme

`screens/settings.ts`: theme (system/light/dark), interface language, progress export/import, a
local features note (link to the README's Ollama section), about.
Theme in `theme.ts` (`vokabruecke:theme`): `applyTheme()` sets `data-theme` and the `theme-color`
metas. In `src/style.css` the light tokens are two identical blocks (media query and
`[data-theme="light"]`): change both. The version comes from `package.json` (`__APP_VERSION__`).

## Design

Graphite palette, light theme from `prefers-color-scheme`, local Inter font
(`src/fonts/InterVariable.woff2`, Latin subset, OFL license next to it), Lucide stroke icons
(`screens/icons.ts`, `icon()`, `setIconLabel()`; no emoji in the interface). Quiz components are in
`screens/quiz-ui.ts` (`QUIZ_HEADER`, `renderQuizProgress`, `feedbackMarkup`, `setFeedback`,
`renderSolvedSentence`); quiz actions sit at the bottom (`.quiz__dock`) except in typing, where the
field follows the card so the keyboard does not hide it. Text keeps at least 4.5:1 contrast in both
themes: `--accent-fill` (not `--accent`) behind white text, `--accent` for borders, focus, progress.

## Deploy

The build uses `base: "./"`, so it works from any subfolder: upload the content of `dist/`. Runtime
paths to `public/` files use `import.meta.env.BASE_URL`, never a leading `/`. `vite.config.ts` allows
ngrok hosts, to try the dev server on a phone over HTTPS.

## Git

Git flow: `main`, `develop`, `feature/*`, `release/*`, `hotfix/*`.
