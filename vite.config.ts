import { existsSync, readdirSync, readFileSync } from "node:fs";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { readManifest, zipPackFolder } from "./scripts/zip-pack.mjs";

const { version } = JSON.parse(readFileSync("./package.json", "utf-8")) as { version: string };

// ngrok: dev server e preview accettano i domini dei tunnel, altrimenti Vite
// risponde "Blocked request" a un Host che non è localhost.
const allowedHosts = [".ngrok-free.app", ".ngrok-free.dev", ".ngrok.app"];

// I pacchetti di `extras/` non stanno nel bundle: diventano `packs/<id>.zip`, elencati in
// `packs/available.json`, che la schermata Pacchetti installa sul dispositivo. In build sono
// file di `dist/`, in dev si generano a ogni richiesta.
function extraPacks(): Plugin {
  const files = (): Map<string, Uint8Array | string> => {
    const result = new Map<string, Uint8Array | string>();
    const available = readdirSync("extras")
      .filter((name) => existsSync(`extras/${name}/manifest.json`))
      .map((name) => {
        const { id, title, version, sourceLang, targetLang } = readManifest(`extras/${name}`);
        const zip = zipPackFolder(`extras/${name}`);
        result.set(`${id}.zip`, zip);
        const file = `${id}.zip`;
        return { id, title, version, sourceLang, targetLang, file, size: zip.length };
      });
    result.set("available.json", JSON.stringify(available));
    return result;
  };
  return {
    name: "vokabruecke-extra-packs",
    generateBundle() {
      for (const [file, source] of files()) {
        this.emitFile({ type: "asset", fileName: `packs/${file}`, source });
      }
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const match = /^\/packs\/([^/?]+\.(?:zip|json))(?:\?.*)?$/.exec(request.url ?? "");
        const source = match ? files().get(match[1]!) : undefined;
        if (source === undefined) {
          next();
          return;
        }
        const type = match![1]!.endsWith(".zip") ? "application/zip" : "application/json";
        response.setHeader("Content-Type", type);
        response.end(source);
      });
    },
  };
}

// Sintesi vocale Phonon via Ollama (solo in locale, vedi src/game/speech.ts): due opzioni di
// avvio e di build, lette dall'ambiente o da .env/.env.local senza il prefisso VITE_.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const phononEnabled = ["true", "1"].includes(
    (env.enable_phonon_vocal_synthesis ?? "").trim().toLowerCase(),
  );
  const phononEndpoint = (env.ollama_audio_speak_endpoint ?? "").trim() || "localhost:11434";
  // Chat in tedesco via Ollama (vedi src/game/chat.ts): spenta di default.
  const chatEnabled = ["true", "1"].includes((env.enable_ollama_chat ?? "").trim().toLowerCase());
  const chatModel = (env.ollama_chat_model ?? "").trim() || "gemma3:12b";

  return {
    // Percorsi relativi: la build funziona in qualunque sottocartella (es. /vokabruecke/).
    base: "./",
    define: {
      __APP_VERSION__: JSON.stringify(version),
      __PHONON_ENABLED__: JSON.stringify(phononEnabled),
      __PHONON_ENDPOINT__: JSON.stringify(phononEndpoint),
      __CHAT_ENABLED__: JSON.stringify(chatEnabled),
      __CHAT_MODEL__: JSON.stringify(chatModel),
    },
    plugins: [extraPacks()],
    server: { allowedHosts },
    preview: { allowedHosts },
  };
});
