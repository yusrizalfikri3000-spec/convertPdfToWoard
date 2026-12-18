export type ToolId =
  | 'pdf-to-word'
  | 'pdf-to-excel'
  | 'pdf-to-image'
  | 'image-to-pdf'
  | 'word-to-pdf'
  | 'excel-to-pdf'
  | 'merge-pdf'
  | 'split-pdf'
  | 'pdf-to-text'
  | 'image-convert';

export type ToolCategory = 'all' | 'from-pdf' | 'to-pdf' | 'organize-pdf' | 'image-text';

export interface ToolDefinition {
  id: ToolId;
  title: string;
  shortTitle: string;
  description: string;
  category: Exclude<ToolCategory, 'all'>;
  accept: string;
  acceptLabel: string;
  multiple: boolean;
  accent: string;
  accentSoft: string;
  fromLabel: string;
  toLabel: string;
  popular?: boolean;
}

export type ProgressCallback = (percent: number, message: string) => void;

export interface RenderedPageImage {
  page: number;
  filename: string;
  blob: Blob;
  url: string;
}

export interface TablePreviewSheet {
  sheetName: string;
  rows: string[][];
}

export interface ConversionResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  summary: string;
  previewImages?: RenderedPageImage[];
  previewTable?: TablePreviewSheet[];
  previewText?: string;
}

export interface HistoryItem {
  id: string;
  toolId: ToolId;
  sourceName: string;
  outputName: string;
  sizeBytes: number;
  timestamp: number;
  url: string;
  summary: string;
}

export interface PositionedTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontName: string;
  fontFamily?: string;
  color?: string;
  isBold: boolean;
  isItalic: boolean;
  isUnderline?: boolean;
  hasSpaceAfter?: boolean;
}

export interface TextLine {
  y: number;
  fontSize: number;
  isBold: boolean;
  isItalic: boolean;
  text: string;
  xStart: number;
  xEnd?: number;
  items?: PositionedTextItem[];
}

export interface StructuredParagraph {
  text: string;
  kind: 'h1' | 'h2' | 'body';
  isBold: boolean;
  isItalic: boolean;
  fontSize: number;
}

export interface HorizontalLineSegment {
  x1: number;
  x2: number;
  y: number;
  thickness: number;
  color: string;
}

export interface VerticalLineSegment {
  x: number;
  y1: number;
  y2: number;
  thickness: number;
  color: string;
}

export interface GraphicBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ColoredTextHint {
  x: number;
  y: number;
  color: string;
}

export interface PageGraphics {
  horizontalLines: HorizontalLineSegment[];
  verticalLines: VerticalLineSegment[];
  graphicBoxes: GraphicBox[];
  coloredTextHints: ColoredTextHint[];
}
