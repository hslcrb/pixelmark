/** Pixel coordinates use the same coordinate space as the source image. */
export interface BoundingBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OCRWord {
  text: string;
  bbox: BoundingBox;
  /** Exact whitespace before this OCR chunk, when supplied by the adapter. */
  separatorBefore?: '' | ' ';
  /** OCR-provided confidence in the range 0–100. Omit when unavailable. */
  confidence?: number;
}

export interface OCRLine {
  id?: string;
  text: string;
  bbox: BoundingBox;
  confidence?: number;
  words?: OCRWord[];
}

export interface AnalyzeOptions {
  width?: number;
  height?: number;
  detectTables?: boolean;
  detectHeadings?: boolean;
  preserveLineBreaks?: boolean;
  /** Flag source lines below this OCR confidence. Default: 70. */
  confidenceThreshold?: number;
  /** Ruled grids found by image analysis, in the same coordinates as OCR. */
  tableGrids?: TableGrid[];
}

export interface TableGrid {
  bbox: BoundingBox;
  /** Increasing separator coordinates, including both outer edges. */
  xBoundaries: number[];
  /** Increasing separator coordinates, including both outer edges. */
  yBoundaries: number[];
}

interface BlockBase {
  id: string;
  bbox: BoundingBox;
  /** Weighted source OCR confidence, not confidence in inferred formatting. */
  confidence: number | null;
  sourceLineIds: string[];
}

export interface HeadingBlock extends BlockBase {
  type: 'heading';
  level: 1 | 2 | 3;
  text: string;
}

export interface ParagraphBlock extends BlockBase {
  type: 'paragraph';
  text: string;
  lines: string[];
}

export interface ListItem {
  text: string;
  checked?: boolean;
  /** Preserve the number actually read instead of silently renumbering it. */
  index?: number;
}

export interface ListBlock extends BlockBase {
  type: 'list';
  ordered: boolean;
  start?: number;
  items: ListItem[];
}

export interface TableBlock extends BlockBase {
  type: 'table';
  header: string[];
  rows: string[][];
  /** Column starts inferred from repeated alignment, in source pixels. */
  columnStarts: number[];
  /** Markdown requires a header; the first observed row is used and flagged. */
  headerInferred: true;
}

export type DocumentBlock = HeadingBlock | ParagraphBlock | ListBlock | TableBlock;

export type IssueCode =
  | 'low-confidence'
  | 'table-header-assumed'
  | 'table-structure-inferred'
  | 'invalid-geometry'
  | 'layout-ambiguous';

export interface EngineIssue {
  code: IssueCode;
  severity: 'info' | 'warning';
  message: string;
  lineIds: string[];
}

export interface DocumentModel {
  version: 1;
  blocks: DocumentBlock[];
  markdown: string;
  plainText: string;
  confidence: number | null;
  issues: EngineIssue[];
  stats: {
    sourceLines: number;
    words: number;
    blocks: number;
    tables: number;
    headings: number;
    characters: number;
  };
}

/** Internal normalized line. Exported for advanced engine adapters. */
export interface NormalizedLine extends OCRLine {
  id: string;
  words: OCRWord[];
}
