// Il corso attivo: la coppia di lingue di cui menu, raccolte, ripasso e chat mostrano i
// contenuti. Si sceglie in home quando i pacchetti ne offrono più d'una.

import { getLocale } from "../i18n";
import { FALLBACK, languagesOf, registeredLanguages, type Languages } from "./languages";
import { primaryLanguage } from "./profiles";

// Subtag primari: `de` e `de-CH` sono lo stesso corso.
export type Course = Languages;

const STORAGE_KEY = "vokabruecke:course";

export function courseOf({ source, target }: Languages): Course {
  return { source: primaryLanguage(source), target: primaryLanguage(target) };
}

export function courseKey(languages: Languages): string {
  const { source, target } = courseOf(languages);
  return `${source}-${target}`;
}

export function availableCourses(): Course[] {
  const courses = new Map(
    registeredLanguages().map((languages) => [courseKey(languages), courseOf(languages)]),
  );
  return [...courses.values()];
}

function stored(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

// La scelta salvata, se c'è ancora un pacchetto di quel corso; altrimenti il primo che parte
// dalla lingua dell'interfaccia, altrimenti il primo.
export function activeCourse(): Course {
  const courses = availableCourses();
  const key = stored();
  return (
    courses.find((course) => courseKey(course) === key) ??
    courses.find((course) => course.source === getLocale()) ??
    courses[0] ??
    FALLBACK
  );
}

export function setActiveCourse(course: Course): void {
  try {
    localStorage.setItem(STORAGE_KEY, courseKey(course));
  } catch {
    // La scelta vale finché non si ricarica.
  }
}

export function inActiveCourse(packId?: string): boolean {
  return courseKey(languagesOf(packId)) === courseKey(activeCourse());
}
