# Contributing

Thank you for helping. By taking part you accept the [code of conduct](CODE_OF_CONDUCT.md).

## Setup

You need Node.js 24 (or 22.13+).

```sh
npm ci
npm run dev
```

Before opening a pull request run what CI runs:

```sh
npm run lint
npx prettier --check .
npm run test
npm run build
npm run check:public
npm run validate-pack -- path/to/pack --strict   # if you changed content
```

## Branches

The project uses git flow: branch from `develop` as `feature/<name>` and open the pull request
against `develop`. `main` holds releases and is what the public demo runs.

## What you can contribute

- **A language profile** (voice, articles, accents, chat): one file in `src/game/profiles/`, added to
  `profiles/index.ts`, with tests in `profiles.test.ts`. Grammar modes for a language belong in its
  profile.
- **An interface translation**: see [docs/translating.md](docs/translating.md).
- **Content**: see [docs/creating-packs.md](docs/creating-packs.md) and
  [docs/pack-format.md](docs/pack-format.md). Review what an AI wrote before proposing it.
- **Bugs and ideas**: open an issue. Say which browser and device: speech features differ a lot.

## Rules

- **No third-party content**: nothing copied from courses, textbooks, apps or word lists. Content you
  contribute must be your own or generated, and is licensed
  [CC BY-SA 4.0](LICENSE-CONTENT.md). Code is MIT.
- **No personal data**: no real names, addresses or private hosts in code or content.
- **No interface text in screens**: add keys to every dictionary in `src/i18n/`.
- **Mobile first**: touch targets of at least 44px, nothing that needs hover.

[CLAUDE.md](CLAUDE.md) maps the code. Comments are in Italian today; translating them is welcome.
