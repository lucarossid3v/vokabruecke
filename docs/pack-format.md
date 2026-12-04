# Pack format (`format: 1`)

A pack is a folder with a `manifest.json` and the section files. The packs in `packs/` are built into
the app; any other pack is imported in the app ("Packs" screen) as a `.zip`. The validator is
`validatePack` (`src/game/pack-validate.ts`): `parsePack` for the manifest, then the parser of each
file. To write content with an AI see [creating-packs.md](creating-packs.md); to check a folder or a
zip: `npm run validate-pack -- <path> [--lang it] [--strict]`.

## Zip

```sh
npm run pack -- path/to/folder [output.zip]
```

A zip made by Finder or the Files app works too: `manifest.json` can be at the root or inside a single
folder. Hidden files and `__MACOSX` are ignored. The limit is 50 MB. Text files are UTF-8.

On import, errors (manifest, missing files) block the pack; invalid lines are reported with file and
line number and discarded. A pack with the same `id` as an already imported one replaces it and keeps
the progress; the `id` of a built-in pack is not allowed.

```json
{
  "format": 1,
  "id": "it-de-base",
  "title": "Italian → German: basics",
  "sourceLang": "it",
  "targetLang": "de",
  "level": "A1-A2",
  "author": "Name",
  "license": "CC BY-SA 4.0",
  "version": "1.0.0",
  "sections": [
    {
      "type": "sentences",
      "groups": [
        {
          "title": "Office",
          "collections": [
            { "file": "sentences/greetings.txt", "title": "Greetings" },
            { "file": "sentences/greetings_easy.txt", "title": "Greetings", "difficulty": "easy" }
          ]
        }
      ]
    }
  ]
}
```

## Manifest

- All fields are required except `level`.
- `id`: letters, digits, `.`, `_`, `-`; not `local`, `local-…` or `legacy`. It identifies the pack in
  the saved progress: changing it starts the progress over.
  `mine-<source>-<target>` is the personal pack the app creates from "Create with an AI": importing a
  zip with that id replaces it (this is how an export is restored).
- `sourceLang` (the language you know) and `targetLang` (the language you study): BCP-47 codes.
- `sections[].type`: `words`, `sentences`, `cases`, `passive`, `reference`, `lessons`.
- `sections[].groups`: the menu groups, in display order. `title` is required except for `passive`.
  Groups with the same title in different packs are merged.
- `collections[].file`: path relative to the manifest, inside a subfolder. The name without extension
  is the collection id: unique within the pack, without `:`, and part of the progress key.
- `collections[].title`: required except for `reference` (the first `# title` is used) and `lessons`
  (the file name is used).
- `collections[].difficulty`: `"easy"` for the easy version of a sentence collection.

## Languages

The `targetLang` code decides what can be played (profiles in `src/game/profiles/`). `de-CH` uses the
`de` profile; the region, if present, applies to speech synthesis and recognition. `sourceLang` and
`targetLang` form the **course**: with packs from different courses the home screen shows a selector.

| Target language     | Answers                          | Extra modes                 | Chat |
| :------------------ | :------------------------------- | :-------------------------- | :--- |
| `de`                | ä/ö/ü/ß = ae/oe/ue/ss            | Der/Die/Das, Plurals, Cases | yes  |
| `it` `en` `fr` `es` | accents and marks are optional   | —                           | yes  |
| others              | only case and spaces are ignored | —                           | no   |

For `de`, `it`, `en`, `fr`, `es` a noun with an article (`la casa`, `l'eau`) typed without it, or with
the wrong one, counts as "almost". The plural marker is written in the **source** language:
`(plurale)` with `it`, `(plural)` with `de`, `en`, `es`, `(pluriel)` with `fr`; the Plurals mode only
exists towards German.

In listening files, vocabulary blocks are recognised by their heading: "Parole nuove",
"Neue Wörter", "New words", "Palabras nuevas" or "Nouveaux mots".

The `cases` section is allowed only if the target language has cases (today `de`): otherwise the pack
is rejected. The `local-` prefix in ids is reserved.

## Files

| Section     | Extension | Line                                                                    |
| :---------- | :-------- | :---------------------------------------------------------------------- |
| `words`     | `.txt`    | `source;target`                                                         |
| `sentences` | `.txt`    | `source;target;word to fill in[;term=translation\|…]`                   |
| `cases`     | `.txt`    | `source;target;form;N\|A\|D[;reason]` (German `targetLang` only)        |
| `passive`   | `.csv`    | `target;source`, `— title —` lines for sections                         |
| `reference` | `.md`     | reduced Markdown: `#`, `##`, paragraphs, `- ` lists, tables, `**bold**` |
| `lessons`   | `.pdf`    | one PDF per lesson, `NN_Title.pdf`                                      |

Malformed lines are discarded with a warning (in the import report, elsewhere in the console).
