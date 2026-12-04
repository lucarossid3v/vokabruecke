import { languagesOf } from "./languages";
import { isOllamaOrigin, ollamaUrl } from "./ollama";
import { primaryLanguage, profileFor, speechLangFor } from "./profiles";
import type { WordPair } from "./types";

let voicesPromise: Promise<SpeechSynthesisVoice[]> | null = null;

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!voicesPromise) {
    voicesPromise = new Promise((resolve) => {
      const existing = window.speechSynthesis.getVoices();
      if (existing.length > 0) {
        resolve(existing);
        return;
      }
      window.speechSynthesis.addEventListener(
        "voiceschanged",
        () => resolve(window.speechSynthesis.getVoices()),
        {
          once: true,
        },
      );
    });
  }
  return voicesPromise;
}

export interface SpeakOptions {
  // 1 = velocità normale. Sotto 1 la voce rallenta.
  rate?: number;
  // Interrompe la frase in corso: evita di accodare più riascolti ravvicinati.
  interrupt?: boolean;
  // La promessa si risolve a fine lettura (o a uno stop) invece che all'avvio.
  untilEnd?: boolean;
}

// Formato di risposta `pcm`: 16 bit little-endian, mono, 24 kHz, senza header (con `wav` l'header
// ha la lunghezza al valore massimo). L'header WAV lo aggiungiamo noi per suonarlo con <audio>.
const PHONON_SAMPLE_RATE = 24000;
const PHONON_TIMEOUT_MS = 15000;

// Phonon (solo per le lingue con un modello nel profilo) passa da Ollama senza HTTPS: si usa solo se la pagina è in http da localhost o dalla rete
// interna (telefono sulla stessa rete). Da HTTPS (ngrok, sito pubblicato) il browser bloccherebbe
// la chiamata (contenuto misto) e si usa la voce del browser come sempre.
function isPhononActive(): boolean {
  return __PHONON_ENABLED__ && isOllamaOrigin();
}

function pcmToWav(pcm: ArrayBuffer): Blob {
  const header = new DataView(new ArrayBuffer(44));
  const writeText = (offset: number, value: string): void => {
    for (let i = 0; i < value.length; i++) {
      header.setUint8(offset + i, value.charCodeAt(i));
    }
  };
  writeText(0, "RIFF");
  header.setUint32(4, 36 + pcm.byteLength, true);
  writeText(8, "WAVE");
  writeText(12, "fmt ");
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true); // PCM
  header.setUint16(22, 1, true); // mono
  header.setUint32(24, PHONON_SAMPLE_RATE, true);
  header.setUint32(28, PHONON_SAMPLE_RATE * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  writeText(36, "data");
  header.setUint32(40, pcm.byteLength, true);
  return new Blob([header, pcm], { type: "audio/wav" });
}

// Audio già generato, per modello e testo: la stessa parola si riascolta spesso.
const phononCache = new Map<string, string>();
let phononAudio: HTMLAudioElement | null = null;
// Cresce a ogni stop o nuova richiesta: una risposta che arriva dopo non deve più suonare.
let phononTicket = 0;

async function phononSource(model: string, text: string): Promise<string> {
  const key = `${model}\n${text}`;
  const cached = phononCache.get(key);
  if (cached) {
    return cached;
  }
  const response = await fetch(ollamaUrl("/v1/audio/speech"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer ollama" },
    body: JSON.stringify({
      model,
      input: text,
      voice: "default",
      response_format: "pcm",
    }),
    signal: AbortSignal.timeout(PHONON_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Ollama ha risposto ${response.status}`);
  }
  const url = URL.createObjectURL(pcmToWav(await response.arrayBuffer()));
  phononCache.set(key, url);
  return url;
}

// Fine di un audio: `ended`, uno stop (`pause`) o un errore; il timeout evita di restare appesi.
function audioEnded(audio: HTMLAudioElement, text: string, rate = 1): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(done, readingTimeout(text, rate));
    for (const type of ["ended", "pause", "error"]) {
      audio.addEventListener(type, done, { once: true });
    }
  });
}

// Tempo massimo di attesa per una frase: alcuni browser non emettono mai `onend`.
function readingTimeout(text: string, rate: number): number {
  return 5000 + (text.length * 120) / Math.max(rate, 0.1);
}

// true se l'audio è partito (o è stato annullato da uno stop), false se serve la voce del browser.
async function speakPhonon(model: string, text: string, options: SpeakOptions): Promise<boolean> {
  stopPhonon();
  const ticket = phononTicket;
  try {
    const url = await phononSource(model, text);
    if (ticket !== phononTicket) {
      return true;
    }
    const audio = new Audio(url);
    audio.playbackRate = options.rate ?? 1;
    phononAudio = audio;
    const ended = options.untilEnd ? audioEnded(audio, text, options.rate) : undefined;
    await audio.play();
    await ended;
    return true;
  } catch (error) {
    if (ticket !== phononTicket) {
      return true;
    }
    console.warn("Phonon non disponibile, uso la voce del browser:", error);
    return false;
  }
}

// Ferma solo l'audio di Phonon (nessun effetto con l'opzione spenta).
export function stopPhonon(): void {
  phononTicket++;
  if (phononAudio) {
    phononAudio.pause();
    phononAudio = null;
  }
}

export function stopSpeech(): void {
  stopPhonon();
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
}

// Il modello Phonon della lingua, se Phonon è acceso e raggiungibile da questa pagina.
function phononModelFor(lang: string): string | undefined {
  return isPhononActive() ? profileFor(lang).phononModel : undefined;
}

export function isSpeechAvailable(lang?: string): boolean {
  return (
    typeof window !== "undefined" &&
    ("speechSynthesis" in window || (lang ? phononModelFor(lang) !== undefined : isPhononActive()))
  );
}

// La voce del browser per la lingua: quella della stessa regione, altrimenti una della lingua.
function voiceFor(voices: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | undefined {
  const tag = (voice: SpeechSynthesisVoice): string => voice.lang.toLowerCase().replace("_", "-");
  const wanted = lang.toLowerCase();
  const primary = primaryLanguage(lang);
  return (
    voices.find((voice) => tag(voice) === wanted) ??
    voices.find((voice) => primaryLanguage(tag(voice)) === primary)
  );
}

// `lang`: codice BCP-47 del testo (quello del pacchetto).
export async function speak(text: string, lang: string, options: SpeakOptions = {}): Promise<void> {
  const model = phononModelFor(lang);
  if (model && (await speakPhonon(model, text, options))) {
    return;
  }
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return;
  }

  const voices = await loadVoices();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = speechLangFor(lang);
  utterance.rate = options.rate ?? 1;
  const voice = voiceFor(voices, utterance.lang);
  if (voice) {
    utterance.voice = voice;
  }
  if (options.interrupt) {
    window.speechSynthesis.cancel();
  }
  const ended = options.untilEnd
    ? new Promise<void>((resolve) => {
        const done = (): void => {
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(done, readingTimeout(text, utterance.rate));
        utterance.onend = done;
        utterance.onerror = done;
      })
    : undefined;
  window.speechSynthesis.speak(utterance);
  await ended;
}

// La parola o la frase nella lingua d'arrivo della coppia.
export function speakTarget(pair: WordPair, options?: SpeakOptions): Promise<void> {
  return speak(pair.target, languagesOf(pair.packId).target, options);
}
