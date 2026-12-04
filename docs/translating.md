# Translating the interface

All interface text lives in `src/i18n/`. English (`en.ts`) is the reference; every other
language is a file with exactly the same keys. Content (packs, collection and group titles,
reference documents) is not part of the interface and is not translated here.

## Add a language

1. Copy `src/i18n/it.ts` to `src/i18n/<code>.ts` (the primary BCP-47 subtag, e.g. `de.ts`) and
   rename the constant.
2. Translate the values. Do not change the keys.
3. In `src/i18n/index.ts`, import the file, add it to `DICTIONARIES`, and add
   `{ value: "<code>", name: "<name in that language>" }` to `LOCALES`.
4. Run `npm run build` (missing or unknown keys are type errors) and `npm run test` (empty
   strings and wrong placeholders fail).

## Rules

- `{name}` placeholders are filled by the app: keep them, with the same names. You can move
  them anywhere in the sentence.
- Objects with `one` and `other` are plurals, chosen with `Intl.PluralRules`. Only these two
  forms are supported: a language that needs more (e.g. Polish or Russian) must first extend
  `tn` in `index.ts`.
- Language names inside sentences come from `Intl.DisplayNames`, so don't translate them.
- Keep button labels short: the app is used mostly on phones.

## In the code

Screens read text with `t("section.key", params)` and `tn("section.key", count)`, at render
time (never in module-level constants, or a language change would not apply). A new key goes
in `en.ts` and in every other dictionary.

The chat prompts in `src/game/profiles/` follow the course languages, not the interface
language.
