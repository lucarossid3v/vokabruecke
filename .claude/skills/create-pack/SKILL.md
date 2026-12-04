---
name: create-pack
description: Create a Vokabrücke content pack (words, sentences, cases, listening, reference) for any language pair, validate it and zip it for import. Use when asked to generate, write or extend study content or a pack for the app.
---

# Create a content pack

1. Ask for what is missing: language the learner knows, language they study, CEFR level,
   topic, which sections, how many lines. Ask where to write the pack; default to a folder
   **outside this repository** (this repo takes no personal or third-party content).
2. Read `docs/pack-format.md` and, for each section, its prompt in `templates/prompts/`. Those
   prompts are the content rules: follow them yourself, filling the `{{…}}` placeholders (see
   `src/game/prompts.ts` for the language-dependent ones). `cases` only towards German.
3. Write `manifest.json` and the files, laid out like `docs/example-pack/`. Use a new `id`
   (changing the id of an existing pack resets the learner's progress) and bump `version` when
   updating one. State the author and license the user gives you; do not invent them.
4. Run `npm run validate-pack -- <folder> --strict` and fix every error and warning until it
   passes.
5. The validator checks the format, not the language. Re-read every line for correctness
   (genders, plurals, cases, natural phrasing, translations that match) and tell the user
   which lines you are not sure about.
6. Run `npm run pack -- <folder> <output.zip>` and tell the user to import the zip from the
   app's "Packs" screen.

Never copy text from copyrighted courses, textbooks or word lists.
