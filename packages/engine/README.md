# @pixelmark/engine

A deterministic TypeScript layout compiler. The package accepts OCR text and pixel
coordinates, infers document structure, and serializes safe Markdown. It performs
no network requests and has no model, framework, DOM, or runtime dependencies.

```ts
import { analyzeDocument, type OCRLine } from './src';

const cumulativeLines: OCRLine[] = [];

// Call whenever a real OCR region completes. Keep coordinates in source-image
// space; add the region's y offset before appending its lines.
function onRegionRecognized(regionLines: OCRLine[]) {
  cumulativeLines.push(...regionLines);
  const document = analyzeDocument(cumulativeLines, {
    detectTables: true,
    detectHeadings: true,
    confidenceThreshold: 70,
  });
  return document;
}
```

## Input and output

`OCRLine` accepts `text`, `bbox: { x0, y0, x1, y1 }`, optional `id`, optional
`confidence` from 0 to 100, and optional `words` with the same box/text/confidence
shape. Coordinates must describe positive-area rectangles. Invalid geometry is
excluded and reported. Missing confidence remains `null` in output, not 100%.
Adapters may set `OCRWord.separatorBefore` to `''` or `' '` using the exact
whitespace in the original OCR line. Table cells preserve that separator between
consecutive chunks from the same source line; missing information defaults to a
space. The engine never guesses Korean word spacing from language semantics.

`AnalyzeOptions.tableGrids` accepts image-derived `TableGrid` hints containing
`bbox`, `xBoundaries`, and `yBoundaries`. Boundary lists are increasing absolute
pixel coordinates including both outer edges. Recognized words are assigned by
their centers, while words outside the grid remain in the surrounding document.
Multi-line cells retain their line breaks. With partial OCR, unrecognized cells
stay empty; no placeholder text or missing content is invented.

`DocumentModel` includes `blocks`, `markdown`, `plainText`, weighted OCR
`confidence`, structured `issues`, and `stats`. Each block carries source line
IDs and a bounding box, so a view can link output to image evidence.

## Heuristics and limits

- Reading order follows vertical positions and then horizontal positions.
- Visually aligned OCR lines are combined into rows.
- A table requires at least three consecutive rows with two or more repeated,
  non-overlapping column starts when no image-derived grid is supplied. Wide gaps
  between words can form cells. Detected ruled grids handle multi-line cells.
- The first observed table row becomes the Markdown header. This assumption is
  explicitly flagged; image geometry cannot prove semantic header roles.
- Headings require text size above estimated body size. Their level is a size
  heuristic, not a semantic classification. Short left-side labels with larger
  type and a wide gutter are kept before their adjacent content.
- Bullet, numbered, and checkbox lists preserve recognized markers/content.
- OCR errors are preserved and flagged by supplied confidence, never repaired by
  generated guesses. Confidence describes OCR text only, not layout certainty.
- Partial results may change structure as additional OCR regions arrive.

Merged cells, rotated layouts, handwriting, multi-column reading order, borderless
two-row tables, and line-wrapped cells without grid hints can require manual correction. The engine
does not synthesize missing cells or translate text. Markdown-sensitive characters
and HTML are escaped so recognized source text cannot become executable markup.

## Modules

| Module | Responsibility |
| --- | --- |
| `types.ts` | Public input, model, block and issue types |
| `geometry.ts` | Coordinate validation, row grouping and confidence aggregation |
| `tables.ts` | Repeated spatial column detection |
| `grids.ts` | Pixel-derived ruled grids and multi-line cell assignment |
| `layout.ts` | Wide gutter segmentation and section label reading order |
| `analyze.ts` | Block classification and snapshot compilation |
| `serialize.ts` | Literal-safe Markdown and plain-text output |

Run the focused regression suite from the project root:

```sh
node --import tsx --test packages/engine/test/*.test.ts
```
