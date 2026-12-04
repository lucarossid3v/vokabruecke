# Extra content

Free content to add to Vokabrücke, generated with Claude, licensed
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). One folder per pack:

- `it-de`: Italian → German, word lists and listening material;
- `it-de-base`: Italian → German, office and IT sentences, cases and reference sheets;
- `en-es`: English → Spanish, a small sample to try a second language pair.

Each folder is a pack: `manifest.json` (titles, order, license) plus the section files. The format is
described in [`docs/pack-format.md`](../docs/pack-format.md).

These packs are not part of the app bundle: the build creates `packs/<id>.zip` for each folder, and
the "Packs" screen installs it with one tap. A new file must also be added to the manifest, and it is
worth raising `version`, so that people who already have the pack see "Update".

Generated content can contain mistakes: corrections are welcome.
