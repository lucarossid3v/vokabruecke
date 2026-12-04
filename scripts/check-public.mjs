// Controlla che i file del repository non contengano dati che non vanno pubblicati:
// indirizzi di rete privata, email diverse da quella dell'autore, host personali, file `.env`.
// Uso: npm run check:public. Esce con 1 se trova qualcosa.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// Contatto pubblico dell'autore (package.json) e indirizzi di esempio.
const ALLOWED_EMAILS = new Set(["l.rossi.d3v@gmail.com", "noreply@anthropic.com"]);
// Il lock file riporta metadati dei pacchetti npm; questo script contiene i pattern.
const SKIPPED = new Set(["package-lock.json", "scripts/check-public.mjs"]);
const BINARY = /\.(png|jpe?g|webp|gif|ico|woff2?|zip|pdf)$/i;

const RULES = [
  {
    name: "private IP address",
    pattern:
      /\b(?:10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2})\b/g,
  },
  { name: "email address", pattern: /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi },
  { name: "ngrok tunnel", pattern: /\b[\w-]+\.ngrok(?:-free)?\.(?:app|dev|io)\b/gi },
  { name: "home folder path", pattern: /\/(?:Users|home)\/[a-z][\w.-]*\//gi },
];

// File tracciati e file nuovi non ignorati.
const files = execFileSync("git", ["ls-files", "-z", "-co", "--exclude-standard"], {
  encoding: "utf-8",
})
  .split("\0")
  .filter(Boolean);

const findings = [];
for (const file of files) {
  const name = file.split("/").pop();
  if (name.startsWith(".env")) {
    findings.push(`${file}: environment file`);
  }
  if (SKIPPED.has(file) || BINARY.test(file)) {
    continue;
  }
  let lines;
  try {
    lines = readFileSync(file, "utf-8").split("\n");
  } catch (error) {
    // Cancellato ma non ancora registrato in git.
    if (error.code === "ENOENT") {
      continue;
    }
    throw error;
  }
  lines.forEach((line, index) => {
    for (const { name: rule, pattern } of RULES) {
      for (const [match] of line.matchAll(pattern)) {
        if (rule === "email address" && ALLOWED_EMAILS.has(match.toLowerCase())) {
          continue;
        }
        findings.push(`${file}:${index + 1}: ${rule}: ${match}`);
      }
    }
  });
}

for (const finding of findings) {
  console.error(finding);
}
console.log(`${files.length} files checked, ${findings.length} findings`);
process.exit(findings.length > 0 ? 1 : 0);
