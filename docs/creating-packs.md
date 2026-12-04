# Creating your own content

Any AI can write content for Vokabrücke. There are two ways to get it into the app. In both,
**read what the AI wrote before you study it**: the validator checks the format, not the language.

## In the app (one collection at a time)

1. **Packs → Create with an AI**.
2. Pick the language you know, the language you study, the content type, level, topic and
   number of lines.
3. **Copy the prompt**, paste it into any AI, then paste the whole answer back, give the
   collection a name and tap **Check**.
4. Read the report (discarded lines are listed with their number) and tap **Import**.

Collections go into one personal pack per language pair (`mine-<source>-<target>`). Using the
same name and type again replaces that collection and keeps your progress. Export the pack from
the Packs screen to keep a copy.

## From files (a whole pack)

1. Make a folder with a `manifest.json` and one file per collection, like
   [`example-pack/`](example-pack/). The format is specified in [pack-format.md](pack-format.md).
2. For each file, use the matching prompt in [`templates/prompts/`](../templates/prompts/),
   replacing the `{{…}}` placeholders. (The app fills them for you: you can copy the prompt
   from there too.)
3. `npm run validate-pack -- path/to/folder` — same checks as the app. `--strict` fails on
   discarded lines too, `--lang it` prints the messages in Italian.
4. `npm run pack -- path/to/folder my-pack.zip`, then **Packs → Import a .zip file**.

With Claude Code you can also ask for a pack directly: the `create-pack` skill in this
repository follows these steps.

## Sections

| Content         | Line format                                          | Prompt                                                        | Example                                                    |
| :-------------- | :--------------------------------------------------- | :------------------------------------------------------------ | :--------------------------------------------------------- |
| Words           | `source;target`                                      | [words.txt](../templates/prompts/words.txt)                   | [at-home.txt](example-pack/words/at-home.txt)              |
| Sentences       | `source;target;word to fill in`                      | [sentences.txt](../templates/prompts/sentences.txt)           | [office.txt](example-pack/sentences/office.txt)            |
| Easy sentences  | `source;target;word;term=translation\|…`             | [sentences-easy.txt](../templates/prompts/sentences-easy.txt) | [office_easy.txt](example-pack/sentences/office_easy.txt)  |
| Cases (German)  | `source;German;form;N\|A\|D;reason`                  | [cases.txt](../templates/prompts/cases.txt)                   | [articles.txt](example-pack/cases/articles.txt)            |
| Listening       | `target;source` (target first), `— title —` headings | [passive.txt](../templates/prompts/passive.txt)               | [first-day.csv](example-pack/passive_listen/first-day.csv) |
| Reference sheet | reduced Markdown                                     | [reference.txt](../templates/prompts/reference.txt)           | [sein.md](example-pack/reference/sein.md)                  |

Lessons (PDF files) have no prompt: add them to a pack by hand.

## Review checklist

- **All**: the two languages are in the right fields, translations match, nothing is invented.
- **Words**: spelling, gender and article, plurals; one clear translation per word.
- **Sentences**: natural phrasing; the blank is a sensible word to guess.
- **Easy sentences**: really simple; glossary translations are in the language you know.
- **Cases**: noun gender, case of the missing form, reason.
- **Listening**: natural spoken language; new words appear in their scene.
- **Reference**: every rule, table cell and example.

Do not put material copied from courses or textbooks into packs you share.
