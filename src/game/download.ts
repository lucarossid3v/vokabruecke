// Scarica dei dati come file; nessuna chiamata di rete.
export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  // Subito dopo il click il browser ha già preso il file.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Il BOM fa aprire bene le dieresi anche negli editor che non indovinano la codifica.
export function downloadText(filename: string, text: string): void {
  downloadBlob(filename, new Blob(["\uFEFF", text], { type: "text/plain;charset=utf-8" }));
}

// Minuscolo, senza accenti (ä/ö/ü/ß diventano ae/oe/ue/ss), tutto ciò che non è lettera o cifra
// diventa un trattino.
export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/ä/g, "ae")
      .replace(/ö/g, "oe")
      .replace(/ü/g, "ue")
      .replace(/ß/g, "ss")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "conversazione"
  );
}
