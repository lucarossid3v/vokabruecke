// Tutto quello che dipende dalla lingua e che il motore usa: voce, normalizzazione delle
// risposte, articoli, numeri parlati e le funzionalità grammaticali (solo dove ci sono).

import type { GrammarCase } from "../types";

// Un paradigma elenca le sue forme per caso. Una forma può valere in più casi
// (`sie`, `uns`) o in più paradigmi (`ihm` sta in er e in es).
export type Paradigm = Record<GrammarCase, string[]>;

export interface CaseRules {
  names: Record<GrammarCase, string>;
  // Gli articoli si scelgono tutti nello stesso gruppo di pulsanti.
  articleGroups: { buttons: string[]; paradigm: Paradigm }[];
  pronouns: Paradigm[];
}

export type ChatLevel = "A0" | "A1" | "A2";

export interface Scenario {
  // Titolo e descrizione sono dell'interfaccia: `scenarios.<id>` nei dizionari.
  id: "bar" | "colloquio" | "medico" | "aeroporto" | "ufficio" | "weekend";
  // Descrizione della parte che recita Ollama.
  prompt: string;
  // Forma di cortesia ("Sie") o confidenziale ("du").
  formal: boolean;
}

// I prompt della chat in una lingua d'arrivo. `learner` è la lingua di partenza (subtag).
export interface ChatProfile {
  // Nome del personaggio della conversazione libera.
  persona: string;
  // Vuoto: si offre solo la conversazione libera.
  scenarios: Scenario[];
  // Argomenti scelti dal codice quando l'utente non ne scrive uno.
  topics: string[];
  // Richiesta del primo messaggio, quando non c'è ancora cronologia.
  opening: string;
  scenarioSystem(scenario: Scenario, level: ChatLevel, learner: string): string;
  textSystem(text: string, topic: string, level: ChatLevel, learner: string): string;
  topicSystem(subject: string, level: ChatLevel, learner: string): string;
  correctionSystem(learner: string): string;
}

export interface LanguageProfile {
  // Subtag primario BCP-47.
  code: string;
  // Lingua di sintesi vocale e riconoscimento quando il pacchetto non indica la regione.
  speechLang: string;
  // Modello di voce Ollama (Phonon), se ne esiste uno per la lingua.
  phononModel?: string;
  // Sostituzioni accettate scrivendo senza la tastiera della lingua (ä → ae).
  foldings: Record<string, string>;
  // Accenti e segni diacritici non contano.
  stripMarks: boolean;
  // Articoli che si possono omettere o sbagliare: la risposta è "quasi". `l'` è l'elisione.
  articles: string[];
  // Tasti per i caratteri che molte tastiere non hanno (digitazione).
  specialChars: string[];
  // I numeri da 0 a 20: il riconoscitore a volte li scrive in cifre.
  numbers: string[];
  // Parola che, tra parentesi nella lingua di partenza, marca le righe del plurale.
  pluralMarker: string;
  // Genere da indovinare con l'articolo (modalità Der/Die/Das).
  gender?: { articles: string[] };
  // Plurali con un articolo fisso (modalità Plurali).
  plural?: { article: string };
  // Esercizi di casi (modalità Casi).
  cases?: CaseRules;
  // Chat con Ollama: senza prompt nella lingua la chat non compare.
  chat?: ChatProfile;
  // Un sostantivo con articolo, come esempio per i prompt.
  nounExample?: string;
  // Titolo dei blocchi di vocaboli dell'ascolto passivo (riconosciuto da `passiveNewWords`).
  newWordsTitle?: string;
}
