import type {
  HorizontalLineSegment,
  PositionedTextItem,
  TextLine,
  VerticalLineSegment,
} from '../types/converter';
import { groupItemsIntoLines } from './pdfLayoutParser';

export interface CellBorders {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
  color: string;
  sizePt: number;
}

export interface DetectedTableCell {
  row: number;
  col: number;
  colSpan: number;
  rowSpan: number;
  verticalMerge?: 'restart' | 'continue';
  skipped?: boolean;
  lines: TextLine[];
  borders: CellBorders;
  alignment: 'left' | 'center' | 'right';
}

export interface DetectedTable {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
  colWidthsPt: number[];
  rowHeightsPt: number[];
  rows: DetectedTableCell[][];
}

export interface TableDetectionResult {
  tables: DetectedTable[];
  standaloneHorizontalLines: HorizontalLineSegment[];
}

function clusterValues(values: number[], tolerance = 3): number[] {
  if (values.length === 0) return [];
  const sorted = [...values].sort((a, b) => a - b);
  const clusters: number[][] = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const last = clusters[clusters.length - 1];
    if (sorted[i] - last[last.length - 1] <= tolerance) {
      last.push(sorted[i]);
    } else {
      clusters.push([sorted[i]]);
    }
  }
  return clusters.map((c) => c.reduce((s, v) => s + v, 0) / c.length);
}

function mergeHorizontalSegments(
  lines: HorizontalLineSegment[],
  yTol = 2,
  gapTol = 4
): HorizontalLineSegment[] {
  const sorted = [...lines].sort((a, b) => a.y - b.y || a.x1 - b.x1);
  const out: HorizontalLineSegment[] = [];

  for (const seg of sorted) {
    const match = out.find(
      (existing) =>
        Math.abs(existing.y - seg.y) <= yTol &&
        seg.x1 <= existing.x2 + gapTol &&
        seg.x2 >= existing.x1 - gapTol
    );
    if (match) {
      match.x1 = Math.min(match.x1, seg.x1);
      match.x2 = Math.max(match.x2, seg.x2);
      match.y = (match.y + seg.y) / 2;
      match.thickness = Math.max(match.thickness, seg.thickness);
    } else {
      out.push({ ...seg });
    }
  }
  return out;
}

function mergeVerticalSegments(
  lines: VerticalLineSegment[],
  xTol = 2,
  gapTol = 4
): VerticalLineSegment[] {
  const sorted = [...lines].sort((a, b) => a.x - b.x || a.y1 - b.y1);
  const out: VerticalLineSegment[] = [];

  for (const seg of sorted) {
    const match = out.find(
      (existing) =>
        Math.abs(existing.x - seg.x) <= xTol &&
        seg.y1 <= existing.y2 + gapTol &&
        seg.y2 >= existing.y1 - gapTol
    );
    if (match) {
      match.y1 = Math.min(match.y1, seg.y1);
      match.y2 = Math.max(match.y2, seg.y2);
      match.x = (match.x + seg.x) / 2;
      match.thickness = Math.max(match.thickness, seg.thickness);
    } else {
      out.push({ ...seg });
    }
  }
  return out;
}

function segmentsIntersect(
  h: HorizontalLineSegment,
  v: VerticalLineSegment,
  tol = 4
): boolean {
  return (
    v.x >= h.x1 - tol &&
    v.x <= h.x2 + tol &&
    h.y >= v.y1 - tol &&
    h.y <= v.y2 + tol
  );
}

function hasHorizontalSpan(
  hLines: HorizontalLineSegment[],
  y: number,
  xStart: number,
  xEnd: number,
  yTol = 3.5
): HorizontalLineSegment | undefined {
  const segLen = Math.max(1, xEnd - xStart);
  return hLines.find((h) => {
    if (Math.abs(h.y - y) > yTol) return false;
    const overlap = Math.min(h.x2, xEnd) - Math.max(h.x1, xStart);
    return overlap >= segLen * 0.55;
  });
}

function hasVerticalSpan(
  vLines: VerticalLineSegment[],
  x: number,
  yStart: number,
  yEnd: number,
  xTol = 3.5
): VerticalLineSegment | undefined {
  const segLen = Math.max(1, yEnd - yStart);
  return vLines.find((v) => {
    if (Math.abs(v.x - x) > xTol) return false;
    const overlap = Math.min(v.y2, yEnd) - Math.max(v.y1, yStart);
    return overlap >= segLen * 0.55;
  });
}

export function detectTablesAndRules(
  rawHorizontal: HorizontalLineSegment[],
  rawVertical: VerticalLineSegment[],
  textItems: PositionedTextItem[]
): TableDetectionResult {
  const hLines = mergeHorizontalSegments(rawHorizontal);
  const vLines = mergeVerticalSegments(rawVertical);

  const usedH = new Set<number>();
  const usedV = new Set<number>();
  const tables: DetectedTable[] = [];

  for (let hi = 0; hi < hLines.length; hi++) {
    if (usedH.has(hi)) continue;

    // BFS connected component of intersecting H and V segments
    const compH = new Set<number>([hi]);
    const compV = new Set<number>();
    const queue: { type: 'h' | 'v'; idx: number }[] = [{ type: 'h', idx: hi }];

    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (curr.type === 'h') {
        const hSeg = hLines[curr.idx];
        for (let vi = 0; vi < vLines.length; vi++) {
          if (!compV.has(vi) && !usedV.has(vi) && segmentsIntersect(hSeg, vLines[vi])) {
            compV.add(vi);
            queue.push({ type: 'v', idx: vi });
          }
        }
      } else {
        const vSeg = vLines[curr.idx];
        for (let hj = 0; hj < hLines.length; hj++) {
          if (!compH.has(hj) && !usedH.has(hj) && segmentsIntersect(hLines[hj], vSeg)) {
            compH.add(hj);
            queue.push({ type: 'h', idx: hj });
          }
        }
      }
    }

    if (compH.size < 2 || compV.size < 2) continue;

    const compHLines = Array.from(compH).map((idx) => hLines[idx]);
    const compVLines = Array.from(compV).map((idx) => vLines[idx]);
    const rowYs = clusterValues(compHLines.map((h) => h.y), 3.5);
    const colXs = clusterValues(compVLines.map((v) => v.x), 3.5);

    if (rowYs.length < 2 || colXs.length < 2) continue;

    // Require at least 2x2 grid or >= 2 cells with text inside
    const numRows = rowYs.length - 1;
    const numCols = colXs.length - 1;
    if (numRows * numCols < 2) continue;

    compH.forEach((idx) => usedH.add(idx));
    compV.forEach((idx) => usedV.add(idx));

    const xMin = colXs[0];
    const xMax = colXs[colXs.length - 1];
    const yMin = rowYs[0];
    const yMax = rowYs[rowYs.length - 1];

    const colWidthsPt = [];
    for (let c = 0; c < numCols; c++) {
      colWidthsPt.push(Math.max(12, colXs[c + 1] - colXs[c]));
    }
    const rowHeightsPt = [];
    for (let r = 0; r < numRows; r++) {
      rowHeightsPt.push(Math.max(12, rowYs[r + 1] - rowYs[r]));
    }

    // Build cell matrix with horizontal span detection
    const cells: DetectedTableCell[][] = [];
    for (let r = 0; r < numRows; r++) {
      const rowCells: DetectedTableCell[] = [];
      let c = 0;
      while (c < numCols) {
        let span = 1;
        while (
          c + span < numCols &&
          !hasVerticalSpan(compVLines, colXs[c + span], rowYs[r], rowYs[r + 1])
        ) {
          span++;
        }

        const cellX1 = colXs[c];
        const cellX2 = colXs[c + span];
        const cellY1 = rowYs[r];
        const cellY2 = rowYs[r + 1];

        const topLine = hasHorizontalSpan(compHLines, cellY1, cellX1, cellX2);
        const bottomLine = hasHorizontalSpan(compHLines, cellY2, cellX1, cellX2);
        const leftLine = hasVerticalSpan(compVLines, cellX1, cellY1, cellY2);
        const rightLine = hasVerticalSpan(compVLines, cellX2, cellY1, cellY2);

        const prevCell = r > 0 ? cells[r - 1]?.[c] : undefined;
        const continuesVerticalMerge =
          Boolean(prevCell && !prevCell.skipped && prevCell.colSpan === span && !topLine);
        if (continuesVerticalMerge && prevCell && !prevCell.verticalMerge) {
          prevCell.verticalMerge = 'restart';
        }

        const cellItems = textItems.filter((item) => {
          const cx = item.x + Math.max(0, item.width) / 2;
          const cy = item.y - item.fontSize * 0.3;
          return (
            cx >= cellX1 - 3 &&
            cx <= cellX2 + 3 &&
            cy >= cellY1 - 4 &&
            cy <= cellY2 + 4
          );
        });

        const cellLines = groupItemsIntoLines(cellItems);
        let alignment: 'left' | 'center' | 'right' = 'left';
        if (cellLines.length > 0) {
          const cellCenter = (cellX1 + cellX2) / 2;
          const lineMidpoints = cellLines.map((l) => {
            const end = l.xEnd ?? l.xStart + l.text.length * l.fontSize * 0.45;
            return (l.xStart + end) / 2;
          });
          const avgMid = lineMidpoints.reduce((a, b) => a + b, 0) / lineMidpoints.length;
          const cellW = cellX2 - cellX1;
          if (Math.abs(avgMid - cellCenter) <= Math.max(8, cellW * 0.14) && cellLines[0].xStart - cellX1 > 6) {
            alignment = 'center';
          }
        }

        const refLine = topLine ?? bottomLine ?? leftLine ?? rightLine;
        rowCells.push({
          row: r,
          col: c,
          colSpan: span,
          rowSpan: 1,
          verticalMerge: continuesVerticalMerge ? 'continue' : undefined,
          lines: cellLines,
          borders: {
            top: Boolean(topLine),
            bottom: Boolean(bottomLine),
            left: Boolean(leftLine),
            right: Boolean(rightLine),
            color: refLine?.color ?? '000000',
            sizePt: refLine?.thickness ?? 0.75,
          },
          alignment,
        });

        for (let s = 1; s < span; s++) {
          rowCells.push({
            row: r,
            col: c + s,
            colSpan: 1,
            rowSpan: 1,
            skipped: true,
            lines: [],
            borders: { top: false, bottom: false, left: false, right: false, color: '000000', sizePt: 0.75 },
            alignment: 'left',
          });
        }
        c += span;
      }
      cells.push(rowCells);
    }

    tables.push({
      xMin,
      yMin,
      xMax,
      yMax,
      colWidthsPt,
      rowHeightsPt,
      rows: cells,
    });
  }

  const standaloneHorizontalLines = hLines.filter((_, idx) => !usedH.has(idx));
  return { tables, standaloneHorizontalLines };
}
