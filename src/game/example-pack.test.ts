import { describe, expect, it } from "vitest";
import { zipSync } from "fflate";
import { validatePack } from "./pack-validate";
import { readPackZip } from "./pack-zip";

const files = import.meta.glob("/docs/example-pack/**/*.{json,txt,csv,md}", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

describe("docs/example-pack", () => {
  it("si carica senza righe scartate", () => {
    const encoder = new TextEncoder();
    const zip = zipSync(
      Object.fromEntries(
        Object.entries(files).map(([path, text]) => [
          path.slice("/docs/example-pack/".length),
          encoder.encode(text),
        ]),
      ),
    );
    const read = readPackZip(zip, "example");
    if (!read.ok) {
      throw new Error(read.error);
    }
    const result = validatePack(read.pack);
    expect(result.ok && result.warnings).toEqual([]);
    expect(result.ok && result.counts).toEqual({
      words: 7,
      sentences: 5,
      cases: 3,
      passive: 4,
      reference: 1,
    });
  });
});
