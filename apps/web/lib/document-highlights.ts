// Coloured highlights in the writing area. A highlight is stored per paragraph as a character range
// of the paragraph's text; one highlight that spans several paragraphs has a piece in each, all
// with the same id. Highlights never overlap: a new one replaces what it covers.
//
// In the stored document a highlighted stretch is a text node with a `highlight` mark:
// `{ type: "text", text, marks: [{ type: "highlight", attrs: { id, color, shape? } }] }`.

export interface Highlight {
  id: string;
  start: number;
  end: number;
  color: HighlightColor;
  // Missing means "duz", the plain rounded band.
  shape?: HighlightShape;
}

export const highlightShapes = [
  { id: "duz", name: "Düz" },
  { id: "firca", name: "Fırça" },
  { id: "dalga", name: "Dalgalı" },
  { id: "kavis", name: "Kavisli" }
] as const;

export type HighlightShape = (typeof highlightShapes)[number]["id"];

export function isHighlightShape(value: unknown): value is HighlightShape {
  return highlightShapes.some((shape) => shape.id === value);
}

export const highlightColors = [
  { id: "kiyi", name: "Kıyı" },
  { id: "nane", name: "Nane" },
  { id: "deniz", name: "Deniz" },
  { id: "limon", name: "Limon" },
  { id: "seftali", name: "Şeftali" },
  { id: "gul", name: "Gül" },
  { id: "lavanta", name: "Lavanta" }
] as const;

export type HighlightColor = (typeof highlightColors)[number]["id"];

export function isHighlightColor(value: unknown): value is HighlightColor {
  return highlightColors.some((color) => color.id === value);
}

export function isHighlightId(value: unknown): value is string {
  return typeof value === "string" && /^[\w-]{1,64}$/.test(value);
}

// Clamps to the text, drops empty and overlapping ranges (the earlier one wins) and joins touching
// pieces of the same highlight.
export function normalizeHighlights(highlights: readonly Highlight[], textLength: number): Highlight[] {
  const result: Highlight[] = [];
  const sorted = highlights
    .map(({ shape, ...highlight }) => ({ ...highlight, ...(shape === undefined || shape === "duz" ? {} : { shape }), start: Math.max(0, Math.min(textLength, highlight.start)), end: Math.max(0, Math.min(textLength, highlight.end)) }))
    .filter((highlight) => highlight.end > highlight.start)
    .sort((a, b) => a.start - b.start);
  for (const highlight of sorted) {
    const previous = result.at(-1);
    if (previous !== undefined && highlight.start < previous.end) {
      if (highlight.end <= previous.end) continue;
      highlight.start = previous.end;
    }
    if (previous !== undefined && previous.id === highlight.id && previous.color === highlight.color && previous.shape === highlight.shape && previous.end === highlight.start) previous.end = highlight.end;
    else result.push(highlight);
  }
  return result;
}

// Puts a highlight over [start, end), cutting away whatever other highlights covered there.
export function addHighlight(highlights: readonly Highlight[], added: Highlight, textLength: number): Highlight[] {
  const kept = highlights.flatMap((highlight) => {
    if (highlight.end <= added.start || highlight.start >= added.end) return [highlight];
    return [
      ...(highlight.start < added.start ? [{ ...highlight, end: added.start }] : []),
      ...(highlight.end > added.end ? [{ ...highlight, start: added.end }] : [])
    ];
  });
  return normalizeHighlights([...kept, added], textLength);
}

export type ParagraphSegment =
  | { kind: "text"; text: string; highlight?: { id: string; color: HighlightColor; shape?: HighlightShape } }
  | { kind: "marker"; linkId: string };

// Splits a paragraph into text runs (each with at most one highlight) and the provenance markers
// between them, in order.
export function paragraphSegments(text: string, links: ReadonlyArray<{ linkId: string; offset: number }>, highlights: readonly Highlight[]): ParagraphSegment[] {
  const ranges = normalizeHighlights(highlights, text.length);
  const markers = [...links].map((link) => ({ ...link, offset: Math.max(0, Math.min(text.length, link.offset)) })).sort((a, b) => a.offset - b.offset);
  const cuts = new Set<number>([0, text.length, ...markers.map((link) => link.offset), ...ranges.flatMap((range) => [range.start, range.end])]);
  const points = [...cuts].sort((a, b) => a - b);
  const segments: ParagraphSegment[] = [];
  let markerIndex = 0;
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index] as number;
    while (markerIndex < markers.length && markers[markerIndex]?.offset === point) {
      segments.push({ kind: "marker", linkId: (markers[markerIndex] as { linkId: string }).linkId });
      markerIndex += 1;
    }
    const next = points[index + 1];
    if (next === undefined || next <= point) continue;
    const range = ranges.find((candidate) => candidate.start <= point && candidate.end >= next);
    segments.push({ kind: "text", text: text.slice(point, next), ...(range === undefined ? {} : { highlight: { id: range.id, color: range.color, ...(range.shape === undefined ? {} : { shape: range.shape }) } }) });
  }
  return segments;
}

export interface HighlightSummary {
  id: string;
  number: number;
  color: HighlightColor;
  text: string;
  sectionId: string;
}

// Numbers highlights 1, 2, 3… in the order they first appear in the document.
export function listHighlights(sections: ReadonlyArray<{ id: string; blocks: ReadonlyArray<{ text: string; highlights?: readonly Highlight[] }> }>): HighlightSummary[] {
  const byId = new Map<string, HighlightSummary>();
  for (const section of sections) {
    for (const block of section.blocks) {
      for (const highlight of normalizeHighlights(block.highlights ?? [], block.text.length)) {
        const piece = block.text.slice(highlight.start, highlight.end).replace(/\s+/g, " ").trim();
        const existing = byId.get(highlight.id);
        if (existing === undefined) byId.set(highlight.id, { id: highlight.id, number: byId.size + 1, color: highlight.color, text: piece, sectionId: section.id });
        else existing.text = `${existing.text} ${piece}`.trim();
      }
    }
  }
  return [...byId.values()];
}
