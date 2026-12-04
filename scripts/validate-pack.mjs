// Controlla un pacchetto con lo stesso validatore dell'app:
// `npm run validate-pack -- <cartella|file.zip> [--lang it] [--strict]`.
// Esce con 1 se ci sono errori; con `--strict` anche se ci sono righe scartate.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));

async function load(module) {
  const result = await runnerImport(join(root, module), { root, configFile: false });
  return result.module;
}

function readFolder(folder) {
  const text = new Map();
  const urls = new Map();
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    const name = relative(folder, path).split(sep).join("/").normalize("NFC");
    if (!entry.isFile() || name.split("/").some((part) => part.startsWith("."))) {
      continue;
    }
    if (/\.(txt|csv|md)$/.test(name)) {
      // Toglie il BOM, come l'import dello zip.
      text.set(name, new TextDecoder().decode(readFileSync(path)));
    } else if (name.endsWith(".pdf")) {
      urls.set(name, name);
    }
  }
  const manifest = JSON.parse(
    new TextDecoder().decode(readFileSync(join(folder, "manifest.json"))),
  );
  return { origin: folder, manifest, text, urls };
}

const usage = "Usage: npm run validate-pack -- <folder|file.zip> [--lang en|it] [--strict]";

try {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { lang: { type: "string" }, strict: { type: "boolean", default: false } },
  });
  const [path] = positionals;
  if (!path) {
    console.error(usage);
    process.exit(1);
  }

  // Un solo runner per modulo darebbe due copie di i18n: si caricano insieme.
  const { validatePack, readPackZip, setLocale, resolveLocale } = await load(
    "scripts/validate-pack-entry.ts",
  );
  setLocale(resolveLocale([values.lang ?? process.env.LANG?.replace("_", "-") ?? "en"]));

  let raw;
  if (statSync(path).isDirectory()) {
    raw = readFolder(path);
  } else {
    const read = readPackZip(new Uint8Array(readFileSync(path)), path);
    if (!read.ok) {
      console.error(`error: ${read.error}`);
      process.exit(1);
    }
    raw = read.pack;
  }

  const result = validatePack(raw);
  if (!result.ok) {
    for (const error of result.errors) {
      console.error(`error: ${error}`);
    }
    process.exit(1);
  }
  for (const { file, message } of result.warnings) {
    console.warn(`warning: ${file}: ${message}`);
  }
  const counts = Object.entries(result.counts)
    .map(([type, count]) => `${type} ${count}`)
    .join(", ");
  console.log(`${result.pack.id}: ${counts}; warnings: ${result.warnings.length}`);
  process.exit(values.strict && result.warnings.length > 0 ? 1 : 0);
} catch (error) {
  console.error(`error: ${error.message}`);
  process.exit(1);
}
