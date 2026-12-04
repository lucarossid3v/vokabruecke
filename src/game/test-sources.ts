// Solo per i test: i pacchetti di `extras/`, che l'app non include nella build.
import { zipSync } from "fflate";
import type { ContentSource, RawPack } from "./content-source";
import { readPackZip } from "./pack-zip";

const files = import.meta.glob("/extras/*/**/*.{json,txt,csv,md}", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

export function extrasZip(folder = "it-de"): Uint8Array {
  const encoder = new TextEncoder();
  const prefix = `/extras/${folder}/`;
  return zipSync(
    Object.fromEntries(
      Object.entries(files)
        .filter(([path]) => path.startsWith(prefix))
        .map(([path, text]) => [path.slice(prefix.length), encoder.encode(text)]),
    ),
  );
}

export function extrasPack(folder = "it-de"): RawPack {
  const result = readPackZip(extrasZip(folder), folder);
  if (!result.ok) {
    throw new Error(result.error);
  }
  return result.pack;
}

export function extrasSource(...folders: string[]): ContentSource {
  return { loadPacks: async () => folders.map((folder) => extrasPack(folder)) };
}
