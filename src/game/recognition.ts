// Riconoscimento vocale (Web Speech API). Trascrive quello che il browser crede
// di aver sentito: non valuta la pronuncia. Su Safari (Mac e iOS) è `webkitSpeechRecognition`,
// su Chrome l'audio passa dai server di Google; Firefox non lo supporta.
// Safari non chiude da solo sul silenzio e non sempre manda un risultato finale:
// si chiedono i risultati parziali, si tiene l'ultimo e si chiude dopo una pausa.
// Su iOS il riconoscitore di sistema è uno solo e un oggetto nuovo a ogni ascolto
// viene interrotto (`aborted`) mentre il vecchio si sta ancora chiudendo: l'istanza
// è una sola, riusata, e un ascolto parte solo quando il precedente è finito.

import { languageName, speechLangFor } from "./profiles";
import { t } from "../i18n";
import { stopPhonon } from "./speech";

// lib.dom ha i tipi dei risultati ma non quello del riconoscitore: qui solo
// la parte che serve.
interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type RecognizerConstructor = new () => Recognizer;

interface RecognitionWindow {
  SpeechRecognition?: RecognizerConstructor;
  webkitSpeechRecognition?: RecognizerConstructor;
}

const LISTEN_TIMEOUT_MS = 8000;
const SILENCE_AFTER_SPEECH_MS = 1200;
// Se dopo abort() l'ascolto vecchio non manda `end`, si riparte con un'istanza nuova.
const ABORT_GRACE_MS = 1000;
const MAX_ALTERNATIVES = 5;

// Diagnostica: con `?debug` nell'URL la sequenza degli eventi del riconoscitore
// resta in memoria e la schermata del Parlato la mostra (utile da iPhone, senza
// Web Inspector).
export const isRecognitionDebug =
  typeof window !== "undefined" && new URLSearchParams(window.location.search).has("debug");
const MAX_LOG_LINES = 80;
const logLines: string[] = [];
const logListeners = new Set<() => void>();
let logOrigin = 0;

function log(message: string): void {
  if (!isRecognitionDebug) {
    return;
  }
  logLines.push(`${Math.round(performance.now() - logOrigin)} ${message}`);
  if (logLines.length > MAX_LOG_LINES) {
    logLines.shift();
  }
  logListeners.forEach((listener) => listener());
}

export function recognitionLog(): string[] {
  return [...logLines];
}

// Restituisce la funzione per smettere di ascoltare.
export function onRecognitionLog(listener: () => void): () => void {
  logListeners.add(listener);
  return () => logListeners.delete(listener);
}

// Su Safari (Mac e iOS) una sessione non continua funziona solo la prima volta: dalla
// seconda il microfono si apre ma l'audio non arriva al riconoscitore (provato su
// iPhone con il log di `?debug`). In modalità continua funziona ogni volta; la
// sessione la chiudiamo noi dopo il risultato finale o una pausa.
const useContinuous =
  typeof navigator !== "undefined" && navigator.vendor === "Apple Computer, Inc.";

// Il microfono tenuto aperto con getUserMedia mentre si gioca: senza, su iPhone
// dal secondo ascolto l'audio non arriva al riconoscitore (provato con `?debug`: le
// prove con `continuous` funzionavano solo con il flusso già aperto).
let micStream: MediaStream | null = null;

async function acquireMic(): Promise<void> {
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    log("getUserMedia ok");
  } catch (error) {
    log(`getUserMedia fallito: ${String(error)}`);
  }
}

// Da chiamare quando si lascia il Parlato: spegne l'indicatore del microfono.
export function releaseMic(): void {
  micStream?.getTracks().forEach((track) => track.stop());
  micStream = null;
}

function recognitionConstructor(): RecognizerConstructor | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  const { SpeechRecognition, webkitSpeechRecognition } = window as unknown as RecognitionWindow;
  return SpeechRecognition ?? webkitSpeechRecognition;
}

export function isRecognitionAvailable(): boolean {
  return recognitionConstructor() !== undefined;
}

const ERROR_KEYS = {
  "not-allowed": "recognition.notAllowed",
  "service-not-allowed": "recognition.serviceNotAllowed",
  "no-speech": "recognition.noSpeech",
  "audio-capture": "recognition.audioCapture",
  network: "recognition.network",
  aborted: "recognition.aborted",
} as const;

type ErrorCode = keyof typeof ERROR_KEYS;

const errorText = (code: ErrorCode): string => t(ERROR_KEYS[code]);

function errorMessage(code: string, lang: string): string {
  if (code === "language-not-supported") {
    return t("recognition.languageUnavailable", { language: languageName(lang) });
  }
  return code in ERROR_KEYS ? errorText(code as ErrorCode) : t("recognition.failed");
}

export interface Listening {
  // Le trascrizioni candidate, dalla più probabile. Rifiuta con un messaggio da mostrare.
  result: Promise<string[]>;
  stop: () => void;
}

// Un ascolto: i gestori di eventi dell'istanza condivisa vengono girati a quello attivo.
interface Session {
  id: number;
  // Lingua da riconoscere, assegnata all'istanza a ogni avvio.
  lang: string;
  onresult: (event: SpeechRecognitionEvent) => void;
  onerror: (event: SpeechRecognitionErrorEvent) => void;
  onend: () => void;
  // Interrompe l'ascolto prima che parta (rifiuta la promessa).
  cancel: (message: string) => void;
  // Fermato dall'utente o dai timer: un `aborted` successivo non è un guasto.
  stopRequested: boolean;
}

let shared: Recognizer | null = null;
let running = false;
let aborting = false;
let current: Session | null = null;
let pending: Session | null = null;
let sessionCount = 0;

function startNow(session: Session): void {
  if (!shared) {
    return;
  }
  current = session;
  shared.lang = session.lang;
  try {
    shared.start();
    running = true;
    log(`s${session.id} start()`);
  } catch (error) {
    log(`s${session.id} start() ha lanciato: ${String(error)}`);
    current = null;
    session.cancel(t("recognition.startFailed"));
  }
}

// Scarta l'istanza condivisa: la prossima chiamata ne crea una nuova.
function resetShared(reason: string): void {
  log(`reset istanza (${reason})`);
  if (shared) {
    shared.onresult = null;
    shared.onerror = null;
    shared.onend = null;
  }
  shared = null;
  running = false;
  aborting = false;
}

function startPending(): void {
  const next = pending;
  pending = null;
  if (next) {
    shared ??= createShared();
    startNow(next);
  }
}

function createShared(): Recognizer {
  const Recognition = recognitionConstructor()!;
  const recognition = new Recognition();
  recognition.continuous = useContinuous;
  recognition.interimResults = true;
  recognition.maxAlternatives = MAX_ALTERNATIVES;

  // Eventi dell'audio, solo per il log.
  const traced = recognition as unknown as Record<string, unknown>;
  for (const name of [
    "audiostart",
    "soundstart",
    "speechstart",
    "speechend",
    "soundend",
    "audioend",
    "nomatch",
    "start",
  ]) {
    traced[`on${name}`] = () => log(`s${current?.id ?? "-"} ${name}`);
  }

  recognition.onresult = (event) => {
    const last = event.results[event.results.length - 1];
    log(
      `s${current?.id ?? "-"} result n=${event.results.length} final=${last?.isFinal} "${last?.[0]?.transcript ?? ""}"`,
    );
    current?.onresult(event);
  };
  recognition.onerror = (event) => {
    const session = current;
    log(`s${session?.id ?? "-"} error ${event.error} (aborting=${aborting})`);
    // `aborted` chiesto da noi (nuovo ascolto o stop) non è un errore.
    if (event.error === "aborted" && (aborting || session?.stopRequested)) {
      return;
    }
    console.warn(`Riconoscimento vocale: ${event.error}`);
    if (event.error === "aborted") {
      // Interrotto dal sistema senza motivo: l'istanza non è più affidabile.
      resetShared("aborted dal sistema");
      current = null;
    }
    session?.onerror(event);
  };
  recognition.onend = () => {
    const session = current;
    log(`s${session?.id ?? "-"} end`);
    running = false;
    aborting = false;
    current = null;
    session?.onend();
    startPending();
  };
  return recognition;
}

// Ascolta una frase nella lingua data (codice BCP-47). Va chiamata da un gesto dell'utente.
export function listen(lang: string): Listening {
  if (!recognitionConstructor()) {
    return {
      result: Promise.reject(new Error(t("recognition.unsupported"))),
      stop: () => {},
    };
  }

  // Il microfono non si apre mentre la sintesi vocale sta ancora parlando (iOS).
  stopPhonon();
  if (
    "speechSynthesis" in window &&
    (window.speechSynthesis.speaking || window.speechSynthesis.pending)
  ) {
    window.speechSynthesis.cancel();
  }

  logOrigin = performance.now();
  sessionCount += 1;
  const id = sessionCount;
  log(
    `listen s${id} running=${running} pending=${pending !== null} shared=${shared !== null} synth=${
      "speechSynthesis" in window && window.speechSynthesis.speaking
    }`,
  );

  let session!: Session;
  let sessionStop: (reason: string) => void = () => {};
  const result = new Promise<string[]>((resolve, reject) => {
    let settled = false;
    // Ultima trascrizione ricevuta, anche se parziale.
    let latest: string[] = [];
    let silenceTimer: number | undefined;
    const stop = (reason: string): void => {
      session.stopRequested = true;
      log(`s${id} stop() da ${reason} (attiva=${current === session})`);
      if (current === session) {
        shared?.stop();
      }
    };
    const timer = window.setTimeout(() => stop("timeout"), LISTEN_TIMEOUT_MS);
    const finish = (action: () => void): void => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        window.clearTimeout(silenceTimer);
        action();
      }
    };

    session = {
      id,
      lang: speechLangFor(lang),
      stopRequested: false,
      onresult: (event) => {
        const alternatives: string[] = [];
        let isFinal = false;
        for (const hypothesis of Array.from(event.results)) {
          isFinal = isFinal || hypothesis.isFinal;
          for (const alternative of Array.from(hypothesis)) {
            alternatives.push(alternative.transcript);
          }
        }
        latest = alternatives;
        if (isFinal) {
          finish(() => resolve(alternatives));
          if (useContinuous) {
            stop("risultato finale");
          }
          return;
        }
        // Risultato parziale: se per un po' non arriva altro, la frase è finita.
        window.clearTimeout(silenceTimer);
        silenceTimer = window.setTimeout(() => stop("silenzio"), SILENCE_AFTER_SPEECH_MS);
      },
      onerror: (event) => {
        finish(() => reject(new Error(errorMessage(event.error, lang))));
      },
      // Chiusura senza risultato finale: si usa l'ultimo parziale, se c'è; altrimenti
      // silenzio.
      onend: () => {
        finish(() =>
          latest.length > 0 ? resolve(latest) : reject(new Error(errorText("no-speech"))),
        );
      },
      cancel: (message) => finish(() => reject(new Error(message))),
    };
    sessionStop = stop;
  });

  if (useContinuous && !micStream) {
    void acquireMic().then(() => beginSession(session, id));
  } else {
    beginSession(session, id);
  }

  return {
    result,
    stop: () => {
      if (pending === session) {
        pending = null;
        session.cancel(errorText("no-speech"));
        return;
      }
      sessionStop("tap");
    },
  };

  // Un ascolto ancora in chiusura va finito prima di aprirne un altro.
  function beginSession(session: Session, id: number): void {
    if (running) {
      pending?.cancel(errorText("aborted"));
      pending = session;
      aborting = true;
      log(`s${id} abort() del precedente`);
      shared?.abort();
      window.setTimeout(() => {
        if (pending === session) {
          const old = current;
          resetShared("nessun end dopo abort");
          current = null;
          old?.onend();
          startPending();
        }
      }, ABORT_GRACE_MS);
    } else {
      shared ??= createShared();
      startNow(session);
    }
  }
}
