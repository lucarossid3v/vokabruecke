// Verifica la comunicazione con Ollama usando le stesse opzioni di vite.config.ts.
// Uso: npm run check:ollama [-- --full] [-- --origin http://<mac-ip>:5173]
//   --full    prova anche una sintesi vocale e una risposta di chat (caricano i modelli)
//   --origin  controlla il CORS anche per questa origine (ripetibile)
import { loadEnv } from "vite";

const args = process.argv.slice(2);
const full = args.includes("--full");
const origins = ["http://localhost:5173"];
args.forEach((a, i) => {
  if (a === "--origin" && args[i + 1]) origins.push(args[i + 1]);
});

const env = loadEnv("development", process.cwd(), "");
const on = (v) => ["true", "1"].includes((v ?? "").trim().toLowerCase());
const phonon = on(env.enable_phonon_vocal_synthesis);
const chat = on(env.enable_ollama_chat);
const chatModel = (env.ollama_chat_model ?? "").trim() || "gemma3:12b";
const PHONON_MODEL = "phonon:40m-de";
let endpoint = (env.ollama_audio_speak_endpoint ?? "").trim() || "localhost:11434";
if (!/^https?:\/\//.test(endpoint)) endpoint = `http://${endpoint}`;
const base = endpoint.replace(/\/+$/, "");

let failed = false;
const ok = (msg) => console.log(`✓ ${msg}`);
const skip = (msg) => console.log(`– ${msg}`);
const ko = (msg, hint) => {
  failed = true;
  console.log(`✗ ${msg}`);
  if (hint) console.log(`    ${hint}`);
};

const describe = (e) => {
  if (e?.name === "TimeoutError") return "timeout";
  const code = e?.cause?.code;
  if (code === "ECONNREFUSED") return "connessione rifiutata";
  return code ?? e?.message ?? String(e);
};

async function timed(fn) {
  const t = Date.now();
  const result = await fn();
  return [result, ((Date.now() - t) / 1000).toFixed(1)];
}

console.log(`Endpoint: ${base}`);
console.log(
  `Phonon: ${phonon ? "acceso" : "spento"} · Chat: ${chat ? `accesa (${chatModel})` : "spenta"}\n`,
);

// 1. Raggiungibilità
try {
  const res = await fetch(`${base}/api/version`, { signal: AbortSignal.timeout(3000) });
  const { version } = await res.json();
  ok(`Ollama risponde (versione ${version})`);
} catch (e) {
  ko(
    `Ollama non raggiungibile: ${describe(e)}`,
    "Avvia l'app Ollama o controlla ollama_audio_speak_endpoint.",
  );
  process.exit(1);
}

// 2. Modelli
let models = [];
try {
  const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(3000) });
  models = (await res.json()).models.map((m) => m.name);
  ok(`${models.length} modelli installati`);
} catch (e) {
  ko(`Elenco modelli non letto: ${describe(e)}`);
}
const hasModel = (name) => models.some((m) => m === name || m === `${name}:latest`);
const checkModel = (label, enabled, name) => {
  if (!enabled) return skip(`${label}: opzione spenta, salto`);
  if (hasModel(name)) ok(`${label}: modello ${name} presente`);
  else ko(`${label}: modello ${name} mancante`, `ollama pull ${name}`);
};
checkModel("Phonon", phonon, PHONON_MODEL);
checkModel("Chat", chat, chatModel);

// 3. CORS (preflight)
for (const origin of origins) {
  try {
    const res = await fetch(`${base}/api/chat`, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
      signal: AbortSignal.timeout(3000),
    });
    const allow = res.headers.get("access-control-allow-origin");
    if (allow === "*" || allow === origin) ok(`CORS accetta ${origin}`);
    else
      ko(
        `CORS rifiuta ${origin} (HTTP ${res.status})`,
        `launchctl setenv OLLAMA_ORIGINS ${origin} (elenco separato da virgole), poi riavvia Ollama.`,
      );
  } catch (e) {
    ko(`CORS ${origin}: ${describe(e)}`);
  }
}

// 4. Prova reale
if (!full) {
  skip("Prova di sintesi e chat non eseguita (usa --full)");
} else {
  if (phonon && hasModel(PHONON_MODEL)) {
    try {
      const [bytes, s] = await timed(async () => {
        const res = await fetch(`${base}/v1/audio/speech`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ model: PHONON_MODEL, input: "Hallo", response_format: "pcm" }),
          signal: AbortSignal.timeout(60000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.arrayBuffer()).byteLength;
      });
      if (bytes > 0) ok(`Sintesi Phonon: ${bytes} byte in ${s} s`);
      else ko("Sintesi Phonon: risposta vuota");
    } catch (e) {
      ko(`Sintesi Phonon: ${describe(e)}`);
    }
  } else skip("Sintesi Phonon: spenta o modello assente, salto");

  if (chat && hasModel(chatModel)) {
    try {
      const [text, s] = await timed(async () => {
        const res = await fetch(`${base}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: chatModel,
            stream: false,
            keep_alive: "10m",
            ...(chatModel.startsWith("qwen3") ? { think: false } : {}),
            options: { num_ctx: 4096, num_predict: 20 },
            messages: [{ role: "user", content: "Sag Hallo." }],
          }),
          signal: AbortSignal.timeout(120000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return (await res.json()).message?.content ?? "";
      });
      if (text.trim()) ok(`Chat ${chatModel}: «${text.trim().slice(0, 60)}» in ${s} s`);
      else ko(`Chat ${chatModel}: risposta vuota`);
    } catch (e) {
      ko(`Chat ${chatModel}: ${describe(e)}`);
    }
  } else skip("Chat: spenta o modello assente, salto");
}

process.exit(failed ? 1 : 0);
