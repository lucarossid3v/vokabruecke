import { chatDe } from "./chat-de";
import type { LanguageProfile } from "./types";

export const de: LanguageProfile = {
  code: "de",
  newWordsTitle: "Neue Wörter",
  speechLang: "de-DE",
  phononModel: "phonon:40m-de",
  foldings: { ä: "ae", ö: "oe", ü: "ue", ß: "ss" },
  stripMarks: false,
  articles: ["der", "die", "das"],
  specialChars: ["ä", "ö", "ü", "ß"],
  numbers: [
    "null",
    "eins",
    "zwei",
    "drei",
    "vier",
    "fünf",
    "sechs",
    "sieben",
    "acht",
    "neun",
    "zehn",
    "elf",
    "zwölf",
    "dreizehn",
    "vierzehn",
    "fünfzehn",
    "sechzehn",
    "siebzehn",
    "achtzehn",
    "neunzehn",
    "zwanzig",
  ],
  pluralMarker: "plural",
  gender: { articles: ["der", "die", "das"] },
  plural: { article: "die" },
  chat: chatDe,
  nounExample: "der Hund",
  cases: {
    names: { N: "Nominativ", A: "Akkusativ", D: "Dativ" },
    // Le forme del maschile, del femminile, del neutro e del plurale.
    articleGroups: [
      {
        buttons: ["der", "die", "das", "den", "dem"],
        paradigm: { N: ["der", "die", "das"], A: ["den", "die", "das"], D: ["dem", "der", "dem"] },
      },
      {
        buttons: ["ein", "eine", "einen", "einem", "einer"],
        paradigm: {
          N: ["ein", "eine", "ein"],
          A: ["einen", "eine", "ein"],
          D: ["einem", "einer", "einem"],
        },
      },
    ],
    pronouns: [
      { N: ["ich"], A: ["mich"], D: ["mir"] },
      { N: ["du"], A: ["dich"], D: ["dir"] },
      { N: ["er"], A: ["ihn"], D: ["ihm"] },
      { N: ["sie"], A: ["sie"], D: ["ihr"] },
      { N: ["es"], A: ["es"], D: ["ihm"] },
      { N: ["wir"], A: ["uns"], D: ["uns"] },
      { N: ["ihr"], A: ["euch"], D: ["euch"] },
      { N: ["sie"], A: ["sie"], D: ["ihnen"] },
    ],
  },
};
