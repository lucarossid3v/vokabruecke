// Carica (o ricarica, dopo un import) tutto il catalogo e riallinea i progressi.

import { initContent, legacyCollection } from "./catalog";
import { builtinSource, importedSource } from "./content-source";
import { migrateProgress, reassignLegacy } from "./progress";

export async function reloadContent(): Promise<string[]> {
  const errors = await initContent([builtinSource, importedSource]);
  migrateProgress(legacyCollection);
  reassignLegacy(legacyCollection);
  return errors;
}
