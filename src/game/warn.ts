// Avvisi dei parser: la riga del file (da 1) e cosa non va. L'import li raccoglie nel report,
// altrove finiscono in console.
export type LineWarn = (line: number, message: string) => void;

export function consoleWarn(source: string): LineWarn {
  return (line, message) => console.warn(`${source}, riga ${line}: ${message}`);
}
