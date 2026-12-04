import { describe, expect, it } from "vitest";
import { buildPrompt, promptsFor } from "./prompts";

const params = (source: string, target: string) => ({
  source,
  target,
  level: "A2",
  topic: "travel",
  count: 30,
});

describe("prompt", () => {
  it.each([
    ["it", "de"],
    ["en", "es"],
    ["ja", "en"],
  ])("%s → %s: nessun segnaposto resta", (source, target) => {
    for (const id of promptsFor(target)) {
      expect(buildPrompt(id, params(source, target))).not.toMatch(/\{\{|\}\}/);
    }
  });

  it("offre i casi solo verso il tedesco", () => {
    expect(promptsFor("de-CH")).toContain("cases");
    expect(promptsFor("es")).not.toContain("cases");
  });

  it("segue il profilo delle lingue", () => {
    const words = buildPrompt("words", params("it", "de"));
    expect(words).toContain("der Hund");
    expect(words).toContain("(plurale)");
    expect(buildPrompt("words", params("en", "es"))).not.toContain("(plural)");
    expect(buildPrompt("passive", params("it", "de"))).toContain(
      "— Neue Wörter —;— Parole nuove —",
    );
    expect(buildPrompt("passive", params("ja", "ko"))).toContain("— New words —");
  });
});
