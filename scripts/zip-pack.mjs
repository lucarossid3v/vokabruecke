// Crea lo zip di un pacchetto: `npm run pack -- <cartella> [uscita.zip]`.
// `zipPackFolder` serve anche a `vite.config.ts` per i pacchetti di `extras/`.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { zipSync } from "fflate";

const PACKED = /\.(txt|csv|md|pdf)$/;

export function readManifest(folder) {
  return JSON.parse(readFileSync(join(folder, "manifest.json"), "utf-8"));
}

export function zipPackFolder(folder) {
  const files = {};
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    const name = relative(folder, path).split(sep).join("/");
    const hidden = name.split("/").some((part) => part.startsWith("."));
    if (entry.isFile() && !hidden && (name === "manifest.json" || PACKED.test(name))) {
      files[name.normalize("NFC")] = readFileSync(path);
    }
  }
  return zipSync(files);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [folder, output] = process.argv.slice(2);
  if (!folder) {
    console.error("Uso: npm run pack -- <cartella del pacchetto> [uscita.zip]");
    process.exit(1);
  }
  try {
    const { id, version } = readManifest(folder);
    const file = output ?? `${id}-${version}.zip`;
    const zip = zipPackFolder(folder);
    writeFileSync(file, zip);
    console.log(`${file}: ${Math.ceil(zip.length / 1024)} KB`);
  } catch (error) {
    console.error(`Pacchetto non creato: ${error.message}`);
    process.exit(1);
  }
}
