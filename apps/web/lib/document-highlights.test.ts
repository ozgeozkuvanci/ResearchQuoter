import { describe, expect, it } from "vitest";

import { addHighlight, listHighlights, normalizeHighlights, paragraphSegments } from "./document-highlights";
import { readSections, writeSections } from "./document-sections";

describe("document highlights", () => {
  it("cuts away what a new highlight covers", () => {
    const first = { id: "a", start: 0, end: 10, color: "nane" as const };
    expect(addHighlight([first], { id: "b", start: 4, end: 6, color: "gul" }, 20)).toEqual([
      { id: "a", start: 0, end: 4, color: "nane" },
      { id: "b", start: 4, end: 6, color: "gul" },
      { id: "a", start: 6, end: 10, color: "nane" }
    ]);
  });

  it("joins touching pieces of one highlight and clamps to the text", () => {
    expect(normalizeHighlights([{ id: "a", start: 0, end: 3, color: "kiyi" }, { id: "a", start: 3, end: 50, color: "kiyi" }], 8)).toEqual([{ id: "a", start: 0, end: 8, color: "kiyi" }]);
  });

  it("splits a paragraph into runs around markers", () => {
    expect(paragraphSegments("Bir iki üç", [{ linkId: "q", offset: 7 }], [{ id: "h", start: 4, end: 10, color: "deniz" }])).toEqual([
      { kind: "text", text: "Bir " },
      { kind: "text", text: "iki", highlight: { id: "h", color: "deniz" } },
      { kind: "marker", linkId: "q" },
      { kind: "text", text: " üç", highlight: { id: "h", color: "deniz" } }
    ]);
  });

  it("numbers highlights in document order, joining pieces across paragraphs", () => {
    const list = listHighlights([
      { id: "s1", blocks: [{ text: "Birinci paragraf", highlights: [{ id: "b", start: 8, end: 16, color: "gul" }] }, { text: "İkinci", highlights: [{ id: "b", start: 0, end: 6, color: "gul" }] }] },
      { id: "s2", blocks: [{ text: "Üçüncü", highlights: [{ id: "a", start: 0, end: 6, color: "limon" }] }] }
    ]);
    expect(list).toEqual([
      { id: "b", number: 1, color: "gul", text: "paragraf İkinci", sectionId: "s1" },
      { id: "a", number: 2, color: "limon", text: "Üçüncü", sectionId: "s2" }
    ]);
  });

  it("survives saving and reading the document", () => {
    const sections = [{
      id: "s",
      title: "Giriş",
      blocks: [{ nodeId: "p", text: "Alıntı burada bitiyor.", links: [{ linkId: "l", offset: 6 }], highlights: [{ id: "h", start: 0, end: 13, color: "seftali" as const }] }]
    }];
    const stored = writeSections(sections);
    expect(readSections(stored)).toEqual(sections);
  });
});
