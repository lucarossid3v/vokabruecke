import { commonChat } from "./chat-common";
import type { LanguageProfile } from "./types";

export const fr: LanguageProfile = {
  code: "fr",
  newWordsTitle: "Nouveaux mots",
  speechLang: "fr-FR",
  foldings: { œ: "oe", æ: "ae" },
  stripMarks: true,
  articles: ["le", "la", "l'", "les", "un", "une"],
  specialChars: ["à", "ç", "é", "è", "ê", "î", "ô", "ù", "œ"],
  numbers: [
    "zéro",
    "un",
    "deux",
    "trois",
    "quatre",
    "cinq",
    "six",
    "sept",
    "huit",
    "neuf",
    "dix",
    "onze",
    "douze",
    "treize",
    "quatorze",
    "quinze",
    "seize",
    "dix-sept",
    "dix-huit",
    "dix-neuf",
    "vingt",
  ],
  pluralMarker: "pluriel",
  nounExample: "le chien",
  chat: commonChat({
    language: "French",
    name: "Camille",
    city: "Paris",
    examples: {
      A0: ["J'aime la pizza.", "Moi aussi ! Tu aimes les pâtes ?"],
      A1: [
        "J'aime jouer au football.",
        "Super ! Moi, je préfère le tennis. Tu joues dans une équipe ?",
      ],
      A2: [
        "Le week-end, j'ai fait une randonnée parce qu'il faisait beau.",
        "C'est génial ! Moi aussi, je suis sortie hier parce que j'avais besoin d'air. Où es-tu allé ?",
      ],
    },
  }),
};
