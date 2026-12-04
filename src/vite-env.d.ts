/// <reference types="vite/client" />

// Versione di package.json, iniettata da vite.config.ts.
declare const __APP_VERSION__: string;

// Opzioni enable_phonon_vocal_synthesis e ollama_audio_speak_endpoint, iniettate da vite.config.ts.
declare const __PHONON_ENABLED__: boolean;
declare const __PHONON_ENDPOINT__: string;

// Opzioni enable_ollama_chat e ollama_chat_model, iniettate da vite.config.ts.
declare const __CHAT_ENABLED__: boolean;
declare const __CHAT_MODEL__: string;
