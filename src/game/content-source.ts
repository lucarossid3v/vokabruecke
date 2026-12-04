// Da dove arrivano i pacchetti: quelli inclusi nella build e quelli importati sul dispositivo.
import { readPackZip, releasePack } from "./pack-zip";
import { listStored } from "./pack-store";

export interface RawPack {
  // Per i messaggi di errore.
  origin: string;
  manifest: unknown;
  // Percorsi relativi al manifest: contenuto dei file di testo e URL dei PDF.
  text: Map<string, string>;
  urls: Map<string, string>;
  imported?: boolean;
}

export interface ContentSource {
  loadPacks(): Promise<RawPack[]>;
}

export const builtinSource: ContentSource = {
  async loadPacks() {
    const { builtinPacks } = await import("./builtin-packs");
    return builtinPacks();
  },
};

// Le blob URL dei PDF restano vive finché non si ricarica il catalogo.
let importedPacks: RawPack[] = [];

export const importedSource: ContentSource = {
  async loadPacks() {
    const stored = await listStored().catch((error: unknown) => {
      console.warn("Pacchetti importati non leggibili:", error);
      return [];
    });
    importedPacks.forEach(releasePack);
    importedPacks = stored
      .sort((a, b) => a.importedAt - b.importedAt)
      .map((record) => {
        const origin = `import:${record.id}`;
        const result = readPackZip(new Uint8Array(record.zip), origin);
        // Uno zip illeggibile resta senza manifest: il catalogo lo segnala e lo salta.
        const raw = result.ok
          ? result.pack
          : { origin, manifest: undefined, text: new Map(), urls: new Map() };
        return { ...raw, imported: true };
      });
    return importedPacks;
  },
};
