// "01_Der neue Präsident….pdf" → numero 1 e titolo "Der neue Präsident…"; senza numero
// nel nome vale la posizione nel gruppo.
export function lessonFromFile(id: string, position: number): { number: number; name: string } {
  const match = /^(\d+)_(.+)$/.exec(id);
  return match ? { number: Number(match[1]), name: match[2]! } : { number: position, name: id };
}
