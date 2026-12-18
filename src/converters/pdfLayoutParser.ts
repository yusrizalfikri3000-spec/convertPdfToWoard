import type {
  PositionedTextItem,
  StructuredParagraph,
  TextLine,
} from '../types/converter';

function getMedian(values: number[], fallback: number): number {
  if (values.length === 0) return fallback;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

export function groupItemsIntoLines(items: PositionedTextItem[]): TextLine[] {
  const nonEmpty = items.filter((item) => item.str.trim().length > 0);
  if (nonEmpty.length === 0) return [];

  const medianFont = getMedian(
    nonEmpty.map((i) => i.fontSize).filter((s) => s > 0),
    11
  );
  const yTolerance = Math.max(2.5, medianFont * 0.45);

  const sorted = [...nonEmpty].sort((a, b) => {
    if (Math.abs(a.y - b.y) <= yTolerance) {
      return a.x - b.x;
    }
    return a.y - b.y;
  });

  const rawGroups: PositionedTextItem[][] = [];
  for (const item of sorted) {
    const lastGroup = rawGroups[rawGroups.length - 1];
    if (lastGroup && Math.abs(lastGroup[0].y - item.y) <= yTolerance) {
      lastGroup.push(item);
    } else {
      rawGroups.push([item]);
    }
  }

  return rawGroups.map((group) => {
    group.sort((a, b) => a.x - b.x);
    let text = '';
    let prevEnd = group[0].x;

    for (let i = 0; i < group.length; i++) {
      const part = group[i];
      const partText = part.str.replace(/\s+/g, ' ');
      if (i === 0) {
        text = partText.trimStart();
      } else {
        const gap = part.x - prevEnd;
        const spaceThreshold = Math.max(0.8, part.fontSize * 0.12);
        const tabThreshold = Math.max(14, part.fontSize * 1.6);
        if (gap > tabThreshold && !text.endsWith(' ')) {
          text += '   ' + partText.trimStart();
        } else if (
          (gap > spaceThreshold || group[i - 1].hasSpaceAfter) &&
          !text.endsWith(' ') &&
          !partText.startsWith(' ')
        ) {
          text += ' ' + partText.trimStart();
        } else {
          text += partText;
        }
      }
      const partW = part.width > 0 ? part.width : partText.length * part.fontSize * 0.45;
      prevEnd = Math.max(prevEnd, part.x + partW);
    }

    const avgFont = getMedian(group.map((g) => g.fontSize), medianFont);
    const boldChars = group.filter((g) => g.isBold).reduce((acc, g) => acc + g.str.length, 0);
    const italicChars = group.filter((g) => g.isItalic).reduce((acc, g) => acc + g.str.length, 0);
    const totalChars = Math.max(1, group.reduce((acc, g) => acc + g.str.length, 0));

    return {
      y: group[0].y,
      fontSize: avgFont,
      isBold: boldChars / totalChars >= 0.6,
      isItalic: italicChars / totalChars >= 0.6,
      text: text.trim(),
      xStart: group[0].x,
      xEnd: prevEnd,
      items: group,
    };
  });
}

export function detectParagraphsFromLines(lines: TextLine[]): StructuredParagraph[] {
  if (lines.length === 0) return [];

  const bodyFont = getMedian(
    lines.map((l) => l.fontSize).filter((s) => s > 0),
    11
  );

  const lineGaps: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    const gap = lines[i].y - lines[i - 1].y;
    if (gap > 0 && gap < bodyFont * 3) {
      lineGaps.push(gap);
    }
  }
  const typicalLineStep = getMedian(lineGaps, bodyFont * 1.35);

  const paragraphs: StructuredParagraph[] = [];
  let buffer: TextLine[] = [lines[0]];

  const flushBuffer = () => {
    if (buffer.length === 0) return;
    const text = buffer.map((l) => l.text).join(' ').replace(/\s+/g, ' ').trim();
    if (!text) {
      buffer = [];
      return;
    }

    const avgFont = getMedian(buffer.map((l) => l.fontSize), bodyFont);
    const allBold = buffer.every((l) => l.isBold);
    const allItalic = buffer.every((l) => l.isItalic);

    let kind: StructuredParagraph['kind'] = 'body';
    if (avgFont >= bodyFont * 1.45 && text.length <= 160) {
      kind = 'h1';
    } else if ((avgFont >= bodyFont * 1.2 || (allBold && buffer.length <= 2)) && text.length <= 140) {
      kind = 'h2';
    }

    paragraphs.push({
      text,
      kind,
      isBold: allBold,
      isItalic: allItalic,
      fontSize: avgFont,
    });
    buffer = [];
  };

  for (let i = 1; i < lines.length; i++) {
    const prev = lines[i - 1];
    const curr = lines[i];
    const gap = curr.y - prev.y;

    const fontChanged = Math.abs(curr.fontSize - prev.fontSize) > bodyFont * 0.18;
    const bigVerticalGap = gap > typicalLineStep * 1.45;
    const bulletStart = /^([•●◦▪\-*]|\d+[.)]|[a-zA-Z][.)])\s+/.test(curr.text);
    const endsSentence = /[.!?:]$/.test(prev.text) && curr.text.length > 0 && curr.xStart > prev.xStart + bodyFont;

    if (fontChanged || bigVerticalGap || bulletStart || endsSentence) {
      flushBuffer();
    }
    buffer.push(curr);
  }
  flushBuffer();

  return paragraphs;
}

interface RowCellSegment {
  x: number;
  text: string;
}

export function extractTableGridFromItems(
  items: PositionedTextItem[],
  columnGapMultiplier = 1.35
): string[][] {
  const nonEmpty = items.filter((item) => item.str.trim().length > 0);
  if (nonEmpty.length === 0) return [];

  const medianFont = getMedian(
    nonEmpty.map((i) => i.fontSize).filter((s) => s > 0),
    10
  );
  const yTolerance = Math.max(3, medianFont * 0.48);

  const sorted = [...nonEmpty].sort((a, b) => {
    if (Math.abs(a.y - b.y) <= yTolerance) {
      return a.x - b.x;
    }
    return a.y - b.y;
  });

  const rowGroups: PositionedTextItem[][] = [];
  for (const item of sorted) {
    const last = rowGroups[rowGroups.length - 1];
    if (last && Math.abs(last[0].y - item.y) <= yTolerance) {
      last.push(item);
    } else {
      rowGroups.push([item]);
    }
  }

  const rowSegments: RowCellSegment[][] = rowGroups.map((group) => {
    group.sort((a, b) => a.x - b.x);
    const segments: RowCellSegment[] = [];
    let currentX = group[0].x;
    let currentText = group[0].str.trim();
    let prevEnd =
      group[0].x +
      Math.max(group[0].width, group[0].str.length * group[0].fontSize * 0.45);

    const colGapThreshold = Math.max(10, medianFont * columnGapMultiplier);

    for (let i = 1; i < group.length; i++) {
      const item = group[i];
      const text = item.str.trim();
      const gap = item.x - prevEnd;

      if (gap >= colGapThreshold) {
        segments.push({ x: currentX, text: currentText });
        currentX = item.x;
        currentText = text;
      } else {
        currentText = currentText ? `${currentText} ${text}` : text;
      }

      prevEnd = Math.max(
        prevEnd,
        item.x + Math.max(item.width, item.str.length * item.fontSize * 0.45)
      );
    }

    if (currentText) {
      segments.push({ x: currentX, text: currentText });
    }
    return segments;
  });

  // Cluster segment X positions into canonical column anchors
  const allXs = rowSegments.flatMap((segList) => segList.map((s) => s.x)).sort((a, b) => a - b);
  const anchorTolerance = Math.max(14, medianFont * 1.6);
  const anchors: number[] = [];

  for (const x of allXs) {
    const existingIdx = anchors.findIndex((a) => Math.abs(a - x) <= anchorTolerance);
    if (existingIdx === -1) {
      anchors.push(x);
    } else {
      // Smoothly center the anchor
      anchors[existingIdx] = (anchors[existingIdx] + x) / 2;
    }
  }
  anchors.sort((a, b) => a - b);

  if (anchors.length === 0) return [];

  const grid: string[][] = rowSegments.map((segments) => {
    const row = Array.from({ length: anchors.length }, () => '');
    for (const seg of segments) {
      let bestIdx = 0;
      let bestDist = Math.abs(seg.x - anchors[0]);
      for (let idx = 1; idx < anchors.length; idx++) {
        const dist = Math.abs(seg.x - anchors[idx]);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = idx;
        }
      }
      row[bestIdx] = row[bestIdx] ? `${row[bestIdx]} ${seg.text}` : seg.text;
    }
    return row;
  });

  // Trim completely empty columns
  const nonEmptyColIndices: number[] = [];
  for (let c = 0; c < anchors.length; c++) {
    if (grid.some((r) => r[c] !== '')) {
      nonEmptyColIndices.push(c);
    }
  }

  return grid
    .map((row) => nonEmptyColIndices.map((c) => row[c]))
    .filter((row) => row.some((cell) => cell !== ''));
}
