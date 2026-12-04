export interface Inline {
  text: string;
  bold: boolean;
}

export type Block =
  | { type: "heading"; level: 1 | 2; text: string }
  | { type: "paragraph"; inline: Inline[] }
  | { type: "list"; items: Inline[][] }
  | { type: "table"; head: Inline[][]; rows: Inline[][][] };

// Il nome del documento è il suo primo `# titolo`.
export function referenceTitle(raw: string, fallback: string): string {
  const match = /^#\s+(.+)$/m.exec(raw);
  return match ? match[1].trim() : fallback;
}

function parseInline(text: string): Inline[] {
  return text
    .split("**")
    .map((part, index) => ({ text: part, bold: index % 2 === 1 }))
    .filter((part) => part.text !== "");
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

// Markdown ridotto: titoli # e ##, paragrafi, elenchi "- ", tabelle con "|" e
// **grassetto**. La riga separatrice delle tabelle (|---|) si ignora.
export function parseReference(text: string): Block[] {
  const blocks: Block[] = [];
  const lines = text.split(/\r?\n/);
  let index = 0;
  while (index < lines.length) {
    const line = lines[index].trim();
    if (line === "") {
      index++;
    } else if (line.startsWith("## ")) {
      blocks.push({ type: "heading", level: 2, text: line.slice(3).trim() });
      index++;
    } else if (line.startsWith("# ")) {
      blocks.push({ type: "heading", level: 1, text: line.slice(2).trim() });
      index++;
    } else if (line.startsWith("- ")) {
      const items: Inline[][] = [];
      while (index < lines.length && lines[index].trim().startsWith("- ")) {
        items.push(parseInline(lines[index].trim().slice(2)));
        index++;
      }
      blocks.push({ type: "list", items });
    } else if (line.startsWith("|")) {
      const rows: string[][] = [];
      while (index < lines.length && lines[index].trim().startsWith("|")) {
        const cells = splitRow(lines[index]);
        if (!cells.every((cell) => /^:?-+:?$/.test(cell))) {
          rows.push(cells);
        }
        index++;
      }
      const [head = [], ...body] = rows;
      blocks.push({
        type: "table",
        head: head.map(parseInline),
        rows: body.map((row) => row.map(parseInline)),
      });
    } else {
      const parts: string[] = [];
      while (index < lines.length && /^[^#|-]/.test(lines[index].trim())) {
        parts.push(lines[index].trim());
        index++;
      }
      if (parts.length === 0) {
        // Riga che non rientra in nessun formato: la si legge come testo.
        parts.push(line);
        index++;
      }
      blocks.push({ type: "paragraph", inline: parseInline(parts.join(" ")) });
    }
  }
  return blocks;
}
