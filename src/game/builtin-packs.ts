import type { RawPack } from "./content-source";

// I pacchetti inclusi nella build: un modulo a parte, caricato con `import()`, così i
// contenuti stanno in un chunk solo. `extras/` non è nella build: si installa dalla
// schermata Pacchetti (zip generati da `vite.config.ts`).
const manifests = import.meta.glob("/packs/*/manifest.json", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const textFiles = import.meta.glob("/packs/*/*/**/*.{txt,csv,md}", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const pdfFiles = import.meta.glob("/packs/*/*/**/*.pdf", {
  query: "?url",
  import: "default",
  eager: true,
}) as Record<string, string>;

function filesUnder(files: Record<string, string>, folder: string): Map<string, string> {
  return new Map(
    Object.entries(files)
      .filter(([path]) => path.startsWith(folder))
      .map(([path, value]) => [path.slice(folder.length), value]),
  );
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function builtinPacks(): RawPack[] {
  return Object.keys(manifests)
    .sort((a, b) => a.localeCompare(b))
    .map((path) => {
      const folder = path.slice(0, path.lastIndexOf("/") + 1);
      return {
        origin: folder,
        manifest: parseJson(manifests[path]!),
        text: filesUnder(textFiles, folder),
        urls: filesUnder(pdfFiles, folder),
      };
    });
}
