# Vokabrücke

A free, open source language-learning app for **any pair of languages**, made for the phone.
No account, no server: your content and your progress stay on your device.

**Demo:** https://lucarossid3v.github.io/vokabruecke/

|                   Home                    |                   Matching                   |                       Sentences                        |                    Packs                     |
| :---------------------------------------: | :------------------------------------------: | :----------------------------------------------------: | :------------------------------------------: |
| ![Home screen](docs/screenshots/home.png) | ![Matching game](docs/screenshots/match.png) | ![Sentence with a gap](docs/screenshots/sentences.png) | ![Content packs](docs/screenshots/packs.png) |

## What you can do

- **Practise** in eight modes: matching, der/die/das, typing, listening, plurals, sentences with a
  gap, speaking and cases (the grammar modes are for German).
- **Review** with spaced repetition (Leitner): the daily review brings back what you got wrong.
- **Study**: passive listening, reference sheets, and an optional chat with a local model.
- **Bring your own content**: ask any AI to write it with the provided prompts, paste or import it,
  and play.

The interface is in English and Italian. Built-in starter packs: Italian → German and
English → German (A1).

Speech features depend on the browser: listening needs speech synthesis, speaking needs speech
recognition (not available in Firefox; in some browsers audio is processed by the vendor's servers).

## Your own content

In the app: **Packs → Create with an AI**, copy the prompt, paste the answer back. For whole packs,
see [creating packs](docs/creating-packs.md) and the [pack format](docs/pack-format.md). More free
packs can be installed from the "Packs" screen.

The validator checks the format, not the language: **read what the AI wrote before you study it**.

Progress is stored in your browser: export it from Settings to keep a copy.

## Development

TypeScript and Vite, no framework. Node.js 24 (or 22.13+).

```sh
npm ci
npm run dev       # dev server
npm run test      # unit tests
npm run lint
npm run build     # static site in dist/, works from any subfolder
```

[CLAUDE.md](CLAUDE.md) maps the code; [CONTRIBUTING.md](CONTRIBUTING.md) explains how to help.

### Optional: local voice and chat with Ollama

Off by default. With [Ollama](https://ollama.com) running locally, put these in `.env.local`:

```sh
enable_ollama_chat=true
ollama_chat_model=gemma3:12b          # ollama pull gemma3:12b
enable_phonon_vocal_synthesis=true    # German voice: ollama pull phonon:40m-de
ollama_audio_speak_endpoint=localhost:11434
```

`npm run check:ollama` tells you what is missing. These features work only when the app is served over
http from your machine or local network, not from the public demo.

## License

Code: [MIT](LICENSE). Content and prompts: [CC BY-SA 4.0](LICENSE-CONTENT.md).
