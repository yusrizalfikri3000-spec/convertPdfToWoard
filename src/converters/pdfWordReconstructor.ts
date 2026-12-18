import {
  AlignmentType,
  BorderStyle,
  HeightRule,
  ImageRun,
  LineRuleType,
  Paragraph,
  Tab,
  TabStopType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  UnderlineType,
  VerticalAlign,
  VerticalMergeType,
  WidthType,
} from 'docx';
import type {
  GraphicBox,
  HorizontalLineSegment,
  PageGraphics,
  PositionedTextItem,
  TextLine,
} from '../types/converter';
import { canvasToBlob, cropCanvasBox } from '../utils/fileHelpers';
import { groupItemsIntoLines } from './pdfLayoutParser';
import { detectTablesAndRules } from './pdfTableDetector';
import type { DetectedTable } from './pdfTableDetector';

export function ptToTwip(pt: number): number {
  return Math.max(0, Math.round(pt * 20));
}

function ptToEighthPt(pt: number): number {
  return Math.max(4, Math.round(pt * 8));
}

function ptToHalfPt(pt: number): number {
  return Math.max(12, Math.round(pt * 2));
}

function pxFromPt(pt: number): number {
  return Math.max(8, Math.round((pt * 96) / 72));
}

function buildTextRunsFromLine(
  line: TextLine,
  overrideBold?: boolean
): TextRun[] {
  const items = line.items;
  if (!items || items.length === 0) {
    return [
      new TextRun({
        text: line.text,
        bold: overrideBold ?? line.isBold,
        italics: line.isItalic,
        size: ptToHalfPt(line.fontSize),
        font: 'Arial',
      }),
    ];
  }

  const sorted = [...items].sort((a, b) => a.x - b.x);
  const runs: TextRun[] = [];
  let prevEnd = sorted[0].x;
  let prevEndedWithSpace = true;

  for (let i = 0; i < sorted.length; i++) {
    const item = sorted[i];
    let prefix = '';
    if (i > 0) {
      const gap = item.x - prevEnd;
      const spaceThreshold = Math.max(0.8, item.fontSize * 0.12);
      if (
        (gap > spaceThreshold || sorted[i - 1].hasSpaceAfter) &&
        !prevEndedWithSpace &&
        !item.str.startsWith(' ')
      ) {
        prefix = ' ';
      }
    }

    const text = `${prefix}${item.str}`;
    if (text.length > 0) {
      runs.push(
        new TextRun({
          text,
          bold: overrideBold ?? item.isBold,
          italics: item.isItalic,
          underline: item.isUnderline ? { type: UnderlineType.SINGLE } : undefined,
          color: item.color && item.color !== '000000' ? item.color : undefined,
          size: ptToHalfPt(item.fontSize),
          font: item.fontFamily ?? 'Arial',
        })
      );
      prevEndedWithSpace = /\s$/.test(text);
    }

    const itemW = item.width > 0 ? item.width : item.str.length * item.fontSize * 0.45;
    prevEnd = Math.max(prevEnd, item.x + itemW);
  }

  return runs;
}

function lineMidX(line: TextLine): number {
  const end = line.xEnd ?? line.xStart + line.text.length * line.fontSize * 0.45;
  return (line.xStart + end) / 2;
}

function lineEndX(line: TextLine): number {
  return line.xEnd ?? line.xStart + line.text.length * line.fontSize * 0.45;
}

function splitLineOnWideColumnGap(line: TextLine): TextLine[] {
  const items = line.items;
  if (!items || items.length < 2) return [line];

  const sorted = [...items].sort((a, b) => a.x - b.x);
  const clusters: PositionedTextItem[][] = [[sorted[0]]];
  let prevEnd =
    sorted[0].x + Math.max(sorted[0].width, sorted[0].str.length * sorted[0].fontSize * 0.45);

  for (let i = 1; i < sorted.length; i++) {
    const item = sorted[i];
    const gap = item.x - prevEnd;
    const prevClusterText = clusters[clusters.length - 1].map((c) => c.str).join('').trim();
    const isShortLabelPrefix = /^([A-Za-z0-9]{1,3}[.)]|[•●\-*])$/.test(prevClusterText);

    if (gap >= 42 && !isShortLabelPrefix) {
      clusters.push([item]);
    } else {
      clusters[clusters.length - 1].push(item);
    }
    prevEnd = Math.max(
      prevEnd,
      item.x + Math.max(item.width, item.str.length * item.fontSize * 0.45)
    );
  }

  if (clusters.length <= 1) return [line];

  return clusters.flatMap((cluster) => groupItemsIntoLines(cluster));
}

function buildWordTableFromDetected(
  table: DetectedTable,
  marginLeftPt: number
): Table {
  const colWidthsTwips = table.colWidthsPt.map((w) => ptToTwip(w));
  const totalWidthTwips = colWidthsTwips.reduce((a, b) => a + b, 0);
  const tableIndentTwips = Math.max(0, ptToTwip(table.xMin - marginLeftPt));

  const rows = table.rows.map((rowCells, rIdx) => {
    const rowHeightPt = table.rowHeightsPt[rIdx] ?? 18;
    const cells = rowCells
      .filter((c) => !c.skipped)
      .map((cell) => {
        const bSize = ptToEighthPt(cell.borders.sizePt);
        const bColor = cell.borders.color;
        const noneBorder = { style: BorderStyle.NONE, size: 0, color: 'auto' };
        const solidBorder = { style: BorderStyle.SINGLE, size: bSize, color: bColor };

        const paragraphs =
          cell.lines.length > 0
            ? cell.lines.map(
                (line, lIdx) =>
                  new Paragraph({
                    alignment:
                      cell.alignment === 'center'
                        ? AlignmentType.CENTER
                        : AlignmentType.LEFT,
                    spacing: {
                      before: lIdx === 0 ? 0 : 20,
                      after: 0,
                      line: Math.round(line.fontSize * 21),
                      lineRule: LineRuleType.AT_LEAST,
                    },
                    children: buildTextRunsFromLine(line),
                  })
              )
            : [new Paragraph({ children: [] })];

        const spanWidthTwips = colWidthsTwips
          .slice(cell.col, cell.col + cell.colSpan)
          .reduce((a, b) => a + b, 0);

        return new TableCell({
          columnSpan: cell.colSpan > 1 ? cell.colSpan : undefined,
          verticalMerge:
            cell.verticalMerge === 'restart'
              ? VerticalMergeType.RESTART
              : cell.verticalMerge === 'continue'
              ? VerticalMergeType.CONTINUE
              : undefined,
          width: { size: spanWidthTwips, type: WidthType.DXA },
          verticalAlign: VerticalAlign.TOP,
          margins: { top: 45, bottom: 45, left: 55, right: 55 },
          borders: {
            top: cell.borders.top ? solidBorder : noneBorder,
            bottom: cell.borders.bottom ? solidBorder : noneBorder,
            left: cell.borders.left ? solidBorder : noneBorder,
            right: cell.borders.right ? solidBorder : noneBorder,
          },
          children: paragraphs,
        });
      });

    return new TableRow({
      height: { value: ptToTwip(rowHeightPt), rule: HeightRule.ATLEAST },
      children: cells,
    });
  });

  return new Table({
    width: { size: totalWidthTwips, type: WidthType.DXA },
    columnWidths: colWidthsTwips,
    layout: TableLayoutType.FIXED,
    indent: tableIndentTwips > 0 ? { size: tableIndentTwips, type: WidthType.DXA } : undefined,
    rows,
  });
}

async function createCroppedImageRun(
  canvas: HTMLCanvasElement,
  box: GraphicBox,
  pageWidth: number,
  pageHeight: number
): Promise<ImageRun> {
  const { canvas: cropped, widthPt, heightPt } = cropCanvasBox(
    canvas,
    box,
    pageWidth,
    pageHeight,
    2
  );
  const blob = await canvasToBlob(cropped, 'image/png', 1);
  const bytes = new Uint8Array(await blob.arrayBuffer());

  return new ImageRun({
    data: bytes,
    transformation: {
      width: pxFromPt(widthPt),
      height: pxFromPt(heightPt),
    },
    type: 'png',
  });
}

interface PositionedBlock {
  y: number;
  yEnd: number;
  element?: Paragraph | Table;
  makeParagraph?: (beforeTwips: number) => Paragraph;
}

export async function reconstructWordPageElements(params: {
  pageWidth: number;
  pageHeight: number;
  marginLeftPt: number;
  marginRightPt: number;
  marginTopPt: number;
  items: PositionedTextItem[];
  graphics: PageGraphics;
  renderedCanvas: HTMLCanvasElement;
}): Promise<(Paragraph | Table)[]> {
  const {
    pageWidth,
    pageHeight,
    marginLeftPt,
    marginRightPt,
    marginTopPt,
    items,
    graphics,
    renderedCanvas,
  } = params;

  const contentRight = pageWidth - marginRightPt;
  const contentWidth = Math.max(120, contentRight - marginLeftPt);

  // 1. Detect tables & standalone horizontal lines
  const { tables, standaloneHorizontalLines } = detectTablesAndRules(
    graphics.horizontalLines,
    graphics.verticalLines,
    items
  );

  // 2. Mark underlined text runs using short horizontal lines just below text baseline
  const usedAsUnderline = new Set<number>();
  const nonTableItems = items.filter((item) => {
    const cx = item.x + Math.max(0, item.width) / 2;
    const cy = item.y - item.fontSize * 0.3;
    return !tables.some(
      (t) => cx >= t.xMin - 4 && cx <= t.xMax + 4 && cy >= t.yMin - 4 && cy <= t.yMax + 4
    );
  });

  for (const item of nonTableItems) {
    const itemEnd = item.x + Math.max(item.width, item.str.length * item.fontSize * 0.45);
    for (let i = 0; i < standaloneHorizontalLines.length; i++) {
      const line = standaloneHorizontalLines[i];
      const lineW = line.x2 - line.x1;
      const dy = line.y - item.y;
      if (
        dy >= -1 &&
        dy <= 5 &&
        lineW <= Math.max(180, item.width + 16) &&
        line.x1 >= item.x - 6 &&
        line.x2 <= itemEnd + 8
      ) {
        item.isUnderline = true;
        if (line.color && line.color !== '000000') {
          item.color = line.color;
        } else if (/@|http|www\.|https?:/i.test(item.str)) {
          item.color = '0563C1';
        }
        usedAsUnderline.add(i);
      }
    }
  }

  const remainingRules = standaloneHorizontalLines.filter(
    (line, idx) => !usedAsUnderline.has(idx) && line.x2 - line.x1 >= 60
  );

  // 3. Filter graphic boxes (ignore boxes inside tables or overlapping wide body text)
  const rawLinesAll = groupItemsIntoLines(nonTableItems);
  const validGraphicBoxes = graphics.graphicBoxes.filter((box) => {
    const inTable = tables.some(
      (t) =>
        box.x >= t.xMin - 4 &&
        box.x + box.width <= t.xMax + 4 &&
        box.y >= t.yMin - 4 &&
        box.y + box.height <= t.yMax + 4
    );
    if (inTable) return false;
    const overlappingLines = rawLinesAll.filter(
      (l) =>
        l.y >= box.y &&
        l.y <= box.y + box.height + 4 &&
        l.xStart < box.x + box.width &&
        lineEndX(l) > box.x
    );
    return overlappingLines.length <= 1;
  });

  const blocks: PositionedBlock[] = [];
  const consumedLineIndices = new Set<number>();
  const consumedRuleIndices = new Set<number>();

  // 4. Add detected tables
  for (const tbl of tables) {
    blocks.push({
      y: tbl.yMin,
      yEnd: tbl.yMax,
      element: buildWordTableFromDetected(tbl, marginLeftPt),
    });
  }

  // 5. Split lines on wide horizontal gaps (multi-column lines)
  const splitLines: TextLine[] = rawLinesAll.flatMap((line) => splitLineOnWideColumnGap(line));

  // 6. Pair graphic boxes with side-by-side header/kop text (Kop Surat!)
  const noneBorder = { style: BorderStyle.NONE, size: 0, color: 'auto' };
  const noCellBorders = {
    top: noneBorder,
    bottom: noneBorder,
    left: noneBorder,
    right: noneBorder,
  };

  for (const box of validGraphicBoxes) {
    const sideLineIndices: number[] = [];
    for (let i = 0; i < splitLines.length; i++) {
      if (consumedLineIndices.has(i)) continue;
      const line = splitLines[i];
      if (
        line.y >= box.y - 6 &&
        line.y <= box.y + box.height + 16 &&
        line.xStart >= box.x + box.width - 8
      ) {
        sideLineIndices.push(i);
      }
    }

    if (sideLineIndices.length > 0) {
      sideLineIndices.forEach((idx) => consumedLineIndices.add(idx));
      const sideLines = sideLineIndices.map((idx) => splitLines[idx]);
      const blockBottomY = Math.max(
        box.y + box.height,
        sideLines[sideLines.length - 1].y + 4
      );

      // Check if a horizontal rule sits directly below the Kop Surat
      let bottomRule: HorizontalLineSegment | undefined;
      for (let rIdx = 0; rIdx < remainingRules.length; rIdx++) {
        if (consumedRuleIndices.has(rIdx)) continue;
        const rule = remainingRules[rIdx];
        if (rule.y >= blockBottomY - 4 && rule.y <= blockBottomY + 18) {
          bottomRule = rule;
          consumedRuleIndices.add(rIdx);
          break;
        }
      }

      const imgRun = await createCroppedImageRun(
        renderedCanvas,
        box,
        pageWidth,
        pageHeight
      );
      const minTextX = Math.min(...sideLines.map((l) => l.xStart));
      const leftColPt = Math.max(60, minTextX - marginLeftPt - 6);
      const rightColPt = Math.max(120, contentWidth - leftColPt);
      const colWidthsTwips = [ptToTwip(leftColPt), ptToTwip(rightColPt)];

      const rightParagraphs = sideLines.map((line, lIdx) => {
        const prevY = lIdx === 0 ? box.y + line.fontSize * 0.85 : sideLines[lIdx - 1].y;
        const extraGap = Math.max(0, line.y - prevY - line.fontSize * 1.15);
        const textIndentPt = Math.max(0, line.xStart - minTextX);
        return new Paragraph({
          indent: textIndentPt > 2 ? { left: ptToTwip(textIndentPt) } : undefined,
          spacing: {
            before: ptToTwip(extraGap),
            after: 10,
            line: Math.round(line.fontSize * 21),
            lineRule: LineRuleType.AT_LEAST,
          },
          children: buildTextRunsFromLine(line),
        });
      });

      const bottomBorderStyle = bottomRule
        ? {
            style: BorderStyle.SINGLE,
            size: ptToEighthPt(Math.max(1.5, bottomRule.thickness)),
            color: bottomRule.color,
          }
        : noneBorder;

      const ruleStartsAtRightCol = Boolean(
        bottomRule && bottomRule.x1 >= box.x + box.width * 0.65
      );

      const kopTable = new Table({
        width: { size: colWidthsTwips[0] + colWidthsTwips[1], type: WidthType.DXA },
        columnWidths: colWidthsTwips,
        layout: TableLayoutType.FIXED,
        borders: {
          top: noneBorder,
          left: noneBorder,
          right: noneBorder,
          insideHorizontal: noneBorder,
          insideVertical: noneBorder,
          bottom: ruleStartsAtRightCol ? noneBorder : bottomBorderStyle,
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: colWidthsTwips[0], type: WidthType.DXA },
                verticalAlign: VerticalAlign.CENTER,
                margins: { top: 0, bottom: bottomRule ? 80 : 0, left: 0, right: 80 },
                borders: {
                  ...noCellBorders,
                  bottom: ruleStartsAtRightCol ? noneBorder : bottomBorderStyle,
                },
                children: [new Paragraph({ children: [imgRun] })],
              }),
              new TableCell({
                width: { size: colWidthsTwips[1], type: WidthType.DXA },
                verticalAlign: VerticalAlign.TOP,
                margins: { top: 0, bottom: bottomRule ? 80 : 0, left: 40, right: 0 },
                borders: {
                  ...noCellBorders,
                  bottom: bottomRule ? bottomBorderStyle : noneBorder,
                },
                children: rightParagraphs,
              }),
            ],
          }),
        ],
      });

      blocks.push({
        y: box.y,
        yEnd: bottomRule ? bottomRule.y : blockBottomY,
        element: kopTable,
      });
    } else {
      const imgRun = await createCroppedImageRun(
        renderedCanvas,
        box,
        pageWidth,
        pageHeight
      );
      const indentTwips = Math.max(0, ptToTwip(box.x - marginLeftPt));
      blocks.push({
        y: box.y,
        yEnd: box.y + box.height,
        makeParagraph: (beforeTwips) =>
          new Paragraph({
            indent: indentTwips > 40 ? { left: indentTwips } : undefined,
            spacing: { before: beforeTwips, after: 0 },
            children: [imgRun],
          }),
      });
    }
  }

  // 7. Add remaining standalone horizontal rules
  for (let rIdx = 0; rIdx < remainingRules.length; rIdx++) {
    if (consumedRuleIndices.has(rIdx)) continue;
    const rule = remainingRules[rIdx];
    blocks.push({
      y: rule.y,
      yEnd: rule.y + rule.thickness,
      element: new Paragraph({
        spacing: { before: 0, after: 40 },
        border: {
          bottom: {
            style: BorderStyle.SINGLE,
            size: ptToEighthPt(Math.max(1, rule.thickness)),
            color: rule.color,
          },
        },
        children: [],
      }),
    });
  }

  // 8. Detect 2-column blocks (e.g. Signature blocks: Mengetahui ... | Krui, 5 Januari 2026 ...)
  const midPageX = pageWidth / 2;
  const remainingLineIndices: number[] = [];
  for (let i = 0; i < splitLines.length; i++) {
    if (!consumedLineIndices.has(i)) {
      remainingLineIndices.push(i);
    }
  }

  // Identify lines that share Y-row with another line across midPageX
  const pairedMultiColLines = new Set<number>();
  for (let a = 0; a < remainingLineIndices.length; a++) {
    const idxA = remainingLineIndices[a];
    const lineA = splitLines[idxA];
    for (let b = a + 1; b < remainingLineIndices.length; b++) {
      const idxB = remainingLineIndices[b];
      const lineB = splitLines[idxB];
      if (Math.abs(lineA.y - lineB.y) <= 8) {
        const leftLine = lineA.xStart < lineB.xStart ? lineA : lineB;
        const rightLine = lineA.xStart < lineB.xStart ? lineB : lineA;
        if (rightLine.xStart - lineEndX(leftLine) >= 35) {
          pairedMultiColLines.add(idxA);
          pairedMultiColLines.add(idxB);
        }
      }
    }
  }

  if (pairedMultiColLines.size > 0) {
    const pairedYs = Array.from(pairedMultiColLines).map((idx) => splitLines[idx].y);
    const minColY = Math.min(...pairedYs) - 38;
    const maxColY = Math.max(...pairedYs) + 24;

    const multiColIndices = remainingLineIndices.filter((idx) => {
      const l = splitLines[idx];
      if (l.y < minColY || l.y > maxColY) return false;
      const isLeftCol = lineEndX(l) <= midPageX + 20;
      const isRightCol = l.xStart >= midPageX - 20;
      return isLeftCol || isRightCol;
    });

    if (multiColIndices.length >= 2) {
      multiColIndices.forEach((idx) => consumedLineIndices.add(idx));
      const blockLines = multiColIndices.map((idx) => splitLines[idx]);
      const blockTopY = Math.min(...blockLines.map((l) => l.y));
      const blockBottomY = Math.max(...blockLines.map((l) => l.y));

      const leftLines = blockLines
        .filter((l) => lineMidX(l) < midPageX)
        .sort((a, b) => a.y - b.y);
      const rightLines = blockLines
        .filter((l) => lineMidX(l) >= midPageX)
        .sort((a, b) => a.y - b.y);

      const buildColParagraphs = (colLines: TextLine[]) => {
        if (colLines.length === 0) return [new Paragraph({ children: [] })];
        return colLines.map((line, idx) => {
          const prevY = idx === 0 ? blockTopY : colLines[idx - 1].y;
          const lineGap =
            idx === 0 ? line.y - blockTopY : Math.max(0, line.y - prevY - line.fontSize * 1.25);
          return new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: {
              before: ptToTwip(Math.max(0, lineGap)),
              after: 0,
              line: Math.round(line.fontSize * 21),
              lineRule: LineRuleType.AT_LEAST,
            },
            children: buildTextRunsFromLine(line),
          });
        });
      };

      const maxLeftEnd = leftLines.length > 0 ? Math.max(...leftLines.map((l) => lineEndX(l))) : midPageX - 10;
      const minRightStart = rightLines.length > 0 ? Math.min(...rightLines.map((l) => l.xStart)) : midPageX + 10;
      const splitX = Math.max(
        marginLeftPt + 60,
        Math.min(contentRight - 60, (maxLeftEnd + minRightStart) / 2)
      );
      const col1Twips = ptToTwip(splitX - marginLeftPt);
      const col2Twips = Math.max(1200, ptToTwip(contentRight - splitX));

      const sigTable = new Table({
        width: { size: col1Twips + col2Twips, type: WidthType.DXA },
        columnWidths: [col1Twips, col2Twips],
        layout: TableLayoutType.FIXED,
        borders: {
          top: noneBorder,
          bottom: noneBorder,
          left: noneBorder,
          right: noneBorder,
          insideHorizontal: noneBorder,
          insideVertical: noneBorder,
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: col1Twips, type: WidthType.DXA },
                margins: { top: 0, bottom: 0, left: 20, right: 20 },
                borders: noCellBorders,
                children: buildColParagraphs(leftLines),
              }),
              new TableCell({
                width: { size: col2Twips, type: WidthType.DXA },
                margins: { top: 0, bottom: 0, left: 20, right: 20 },
                borders: noCellBorders,
                children: buildColParagraphs(rightLines),
              }),
            ],
          }),
        ],
      });

      blocks.push({
        y: blockTopY,
        yEnd: blockBottomY,
        element: sigTable,
      });
    }
  }

  // 9. Process remaining body/title/section paragraphs in order
  const leftoverLines = splitLines
    .filter((_, idx) => !consumedLineIndices.has(idx))
    .sort((a, b) => a.y - b.y);

  // Determine typical line step for body lines
  const stepCandidates: number[] = [];
  for (let i = 1; i < leftoverLines.length; i++) {
    const gap = leftoverLines[i].y - leftoverLines[i - 1].y;
    if (gap > 4 && gap < leftoverLines[i].fontSize * 2.4) {
      stepCandidates.push(gap);
    }
  }
  stepCandidates.sort((a, b) => a - b);
  const typicalStep =
    stepCandidates.length > 0
      ? stepCandidates[Math.floor(stepCandidates.length / 2)]
      : 14;

  const isCenteredLine = (line: TextLine): boolean => {
    const end = lineEndX(line);
    const leftOffset = line.xStart - marginLeftPt;
    const rightOffset = contentRight - end;
    return (
      leftOffset >= 28 &&
      rightOffset >= 28 &&
      Math.abs(leftOffset - rightOffset) <= 24
    );
  };

  const isRightAlignedLine = (line: TextLine): boolean => {
    const end = lineEndX(line);
    return (
      line.xStart > pageWidth * 0.55 &&
      Math.abs(end - contentRight) <= 20
    );
  };

  let idx = 0;
  while (idx < leftoverLines.length) {
    const first = leftoverLines[idx];
    const centered = isCenteredLine(first);
    const rightAligned = !centered && isRightAlignedLine(first);

    // Check for label + tab heading like "A.  Latar Belakang" (multi-item or single-item with spaces)
    const firstItems = first.items ? [...first.items].sort((a, b) => a.x - b.x) : [];
    const singleItemMatch =
      firstItems.length === 1
        ? firstItems[0].str.trim().match(/^([A-Za-z0-9]{1,3}[.)])\s{2,}(.+)$/)
        : null;
    const hasMultiItemLabelTab =
      !centered &&
      !rightAligned &&
      firstItems.length >= 2 &&
      /^([A-Za-z0-9]{1,3}[.)]|[•●\-*])$/.test(firstItems[0].str.trim()) &&
      firstItems[1].x - (firstItems[0].x + firstItems[0].width) >= 5;
    const hasLabelTab = hasMultiItemLabelTab || Boolean(!centered && !rightAligned && singleItemMatch);

    if (centered || rightAligned || hasLabelTab) {
      const indentLeftPt = centered || rightAligned ? 0 : Math.max(0, first.xStart - marginLeftPt);

      let runs: TextRun[];
      let tabStops: { type: (typeof TabStopType)[keyof typeof TabStopType]; position: number }[] | undefined;

      if (hasMultiItemLabelTab) {
        const labelItem = firstItems[0];
        const restLine: TextLine = {
          ...first,
          items: firstItems.slice(1),
        };
        const tabPosPt = Math.max(12, firstItems[1].x - marginLeftPt);
        tabStops = [{ type: TabStopType.LEFT, position: ptToTwip(tabPosPt) }];
        runs = [
          new TextRun({
            children: [labelItem.str.trim(), new Tab()],
            bold: labelItem.isBold,
            italics: labelItem.isItalic,
            size: ptToHalfPt(labelItem.fontSize),
            font: labelItem.fontFamily ?? 'Arial',
          }),
          ...buildTextRunsFromLine(restLine),
        ];
      } else if (singleItemMatch) {
        const labelItem = firstItems[0];
        const tabPosPt = Math.max(16, indentLeftPt + labelItem.fontSize * 1.8);
        tabStops = [{ type: TabStopType.LEFT, position: ptToTwip(tabPosPt) }];
        runs = [
          new TextRun({
            children: [singleItemMatch[1], new Tab(), singleItemMatch[2]],
            bold: labelItem.isBold,
            italics: labelItem.isItalic,
            size: ptToHalfPt(labelItem.fontSize),
            font: labelItem.fontFamily ?? 'Arial',
          }),
        ];
      } else {
        runs = buildTextRunsFromLine(first);
      }

      blocks.push({
        y: first.y - first.fontSize * 0.85,
        yEnd: first.y + first.fontSize * 0.25,
        makeParagraph: (beforeTwips) =>
          new Paragraph({
            alignment: centered
              ? AlignmentType.CENTER
              : rightAligned
              ? AlignmentType.RIGHT
              : AlignmentType.LEFT,
            indent: indentLeftPt > 2 ? { left: ptToTwip(indentLeftPt) } : undefined,
            tabStops,
            spacing: {
              before: beforeTwips,
              after: 0,
              line: Math.round(first.fontSize * 21),
              lineRule: LineRuleType.AT_LEAST,
            },
            children: runs,
          }),
      });
      idx++;
      continue;
    }

    // Merge wrapped body lines within the same paragraph
    const group: TextLine[] = [first];
    while (idx + 1 < leftoverLines.length) {
      const prev = leftoverLines[idx];
      const next = leftoverLines[idx + 1];
      const gap = next.y - prev.y;

      const nextCentered = isCenteredLine(next);
      const nextRight = isRightAlignedLine(next);
      const nextItems = next.items ? [...next.items].sort((a, b) => a.x - b.x) : [];
      const nextHasLabelTab =
        nextItems.length >= 2 &&
        /^([A-Za-z0-9]{1,3}[.)]|[•●\-*])$/.test(nextItems[0].str.trim()) &&
        nextItems[1].x - (nextItems[0].x + nextItems[0].width) >= 6;

      const sameLeftIndent = Math.abs(next.xStart - first.xStart) <= 8;
      const sameFont = Math.abs(next.fontSize - first.fontSize) <= 1.5;
      const closeY = gap > 0 && gap <= Math.max(typicalStep * 1.4, first.fontSize * 2.1);
      const prevWrapped = lineEndX(prev) >= contentRight - 55;

      if (
        !nextCentered &&
        !nextRight &&
        !nextHasLabelTab &&
        sameLeftIndent &&
        sameFont &&
        closeY &&
        prevWrapped
      ) {
        group.push(next);
        idx++;
      } else {
        break;
      }
    }

    const indentLeftPt = Math.max(0, first.xStart - marginLeftPt);
    const anyLineReachesRight =
      group.length > 1 && group.slice(0, -1).some((l) => lineEndX(l) >= contentRight - 22);

    const combinedRuns: TextRun[] = [];
    for (let g = 0; g < group.length; g++) {
      if (g > 0) {
        combinedRuns.push(
          new TextRun({
            text: ' ',
            size: ptToHalfPt(group[g].fontSize),
            font: group[g].items?.[0]?.fontFamily ?? 'Arial',
          })
        );
      }
      combinedRuns.push(...buildTextRunsFromLine(group[g]));
    }

    const lastLine = group[group.length - 1];
    let avgStepPt = first.fontSize * 1.2;
    if (group.length > 1) {
      const steps: number[] = [];
      for (let g = 1; g < group.length; g++) {
        const d = group[g].y - group[g - 1].y;
        if (d > 4) steps.push(d);
      }
      if (steps.length > 0) {
        avgStepPt = steps.reduce((a, b) => a + b, 0) / steps.length;
      }
    }

    blocks.push({
      y: first.y - first.fontSize * 0.85,
      yEnd: lastLine.y + lastLine.fontSize * 0.25,
      makeParagraph: (beforeTwips) =>
        new Paragraph({
          alignment: anyLineReachesRight ? AlignmentType.JUSTIFIED : AlignmentType.LEFT,
          indent: indentLeftPt > 2 ? { left: ptToTwip(indentLeftPt) } : undefined,
          spacing: {
            before: beforeTwips,
            after: 0,
            line: ptToTwip(Math.max(first.fontSize * 1.05, avgStepPt)),
            lineRule: LineRuleType.AT_LEAST,
          },
          children: combinedRuns,
        }),
    });
    idx++;
  }

  // 10. Sort all blocks top-to-bottom and apply exact spacing.before directly on paragraphs
  blocks.sort((a, b) => a.y - b.y);
  const output: (Paragraph | Table)[] = [];
  let cursorY = marginTopPt;

  for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
    const blk = blocks[bIdx];
    const gapPt = Math.max(0, blk.y - cursorY);
    const beforeTwips = bIdx === 0 ? 0 : ptToTwip(Math.min(gapPt, 160));

    if (blk.makeParagraph) {
      output.push(blk.makeParagraph(beforeTwips));
    } else if (blk.element) {
      if (bIdx > 0 && gapPt > 10) {
        output.push(
          new Paragraph({
            spacing: { before: beforeTwips, after: 0, line: 20 },
            children: [new TextRun({ text: '', size: 2 })],
          })
        );
      }
      output.push(blk.element);
    }
    cursorY = Math.max(cursorY, blk.yEnd);
  }

  return output;
}
