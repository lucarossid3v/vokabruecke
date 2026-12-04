// Tema dell'interfaccia: "system" segue prefers-color-scheme, gli altri lo forzano.
// La scelta sta in localStorage (per browser e per origine, come i progressi).
export type Theme = "system" | "light" | "dark";

const STORAGE_KEY = "vokabruecke:theme";

// Stessi valori di `--bg` in src/style.css e dei meta theme-color di index.html.
const THEME_COLORS = { dark: "#0e1014", light: "#f5f6f8" } as const;

export function getTheme(): Theme {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === "light" || raw === "dark" ? raw : "system";
  } catch {
    return "system";
  }
}

export function setTheme(theme: Theme): void {
  try {
    if (theme === "system") {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, theme);
    }
  } catch {
    console.warn("Impossibile salvare il tema (localStorage non disponibile).");
  }
}

// Imposta `data-theme` sulla radice (il CSS lo legge) e allinea la barra del
// browser: con un tema forzato i due meta theme-color hanno lo stesso colore.
export function applyTheme(): void {
  const theme = getTheme();
  const root = document.documentElement;
  if (theme === "system") {
    delete root.dataset.theme;
  } else {
    root.dataset.theme = theme;
  }
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.dataset.system ??= meta.content;
    meta.content = theme === "system" ? meta.dataset.system : THEME_COLORS[theme];
  }
}
