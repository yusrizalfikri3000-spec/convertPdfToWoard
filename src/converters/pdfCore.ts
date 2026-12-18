import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import type {
  ColoredTextHint,
  GraphicBox,
  HorizontalLineSegment,
  PageGraphics,
  PositionedTextItem,
  VerticalLineSegment,
} from '../types/converter';
export type { ColoredTextHint, PageGraphics };

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type LoadedPdf = pdfjsLib.PDFDocumentProxy;

const DrawOPS = {
  moveTo: 0,
  lineTo: 1,
  curveTo: 2,
  quadraticCurveTo: 3,
  closePath: 4,
} as const;

type Matrix = [number, number, number, number, number, number];

function multiplyMatrix(m1: Matrix, m2: Matrix): Matrix {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function transformPoint(m: Matrix, x: number, y: number, pageHeight: number): { x: number; y: number } {
  const px = m[0] * x + m[2] * y + m[4];
  const py = m[1] * x + m[3] * y + m[5];
  return { x: px, y: pageHeight - py };
}

function normalizeColorHex(raw: unknown): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
      return trimmed.slice(1).toUpperCase();
    }
    if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
      const r = trimmed[1];
      const g = trimmed[2];
      const b = trimmed[3];
      return `${r}${r}${g}${g}${b}${b}`.toUpperCase();
    }
    const rgbMatch = trimmed.match(/rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgbMatch) {
      return [rgbMatch[1], rgbMatch[2], rgbMatch[3]]
        .map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0'))
        .join('')
        .toUpperCase();
    }
  }
  return '000000';
}

function mapFontFamily(rawFont: string): string {
  const lower = rawFont.toLowerCase();
  if (/courier|mono|consolas|menlo/.test(lower)) {
    return 'Courier New';
  }
  if (/calibri/.test(lower)) {
    return 'Calibri';
  }
  if (/sans-serif|arial|helvetica|tahoma|verdana|segoe/.test(lower)) {
    return 'Arial';
  }
  if (/times|serif|georgia|cambria|garamond/.test(lower)) {
    return 'Times New Roman';
  }
  return 'Arial';
}

function isArrayLikeNumbers(val: unknown): val is ArrayLike<number> {
  return Boolean(
    val &&
      typeof val === 'object' &&
      typeof (val as ArrayLike<number>).length === 'number'
  );
}

export async function loadPdfFromFile(file: File): Promise<LoadedPdf> {
  const data = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data });
  return loadingTask.promise;
}

export async function getPdfPageCount(file: File): Promise<number> {
  const pdf = await loadPdfFromFile(file);
  const count = pdf.numPages;
  await pdf.destroy();
  return count;
}

export async function renderPdfPageToCanvas(
  pdf: LoadedPdf,
  pageNumber: number,
  scale: number
): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal menginisialisasi Canvas 2D untuk merender halaman PDF.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
    background: 'rgb(255,255,255)',
  }).promise;

  return canvas;
}

export async function renderPdfBackgroundWithoutText(
  pdf: LoadedPdf,
  pageNumber: number,
  scale: number
): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const opList = await page.getOperatorList();
  const OPS = pdfjsLib.OPS;

  const textOpIndices = new Set<number>();
  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    if (
      fn === OPS.showText ||
      fn === OPS.showSpacedText ||
      fn === OPS.nextLineShowText ||
      fn === OPS.nextLineSetSpacingShowText
    ) {
      textOpIndices.add(i);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal menginisialisasi Canvas 2D.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
    background: 'rgb(255,255,255)',
    operationsFilter: (index: number) => !textOpIndices.has(index),
  }).promise;

  return canvas;
}

interface GraphicsState {
  ctm: Matrix;
  lineWidth: number;
  strokeColor: string;
  fillColor: string;
}

export async function extractPageGraphics(
  pdf: LoadedPdf,
  pageNumber: number
): Promise<PageGraphics> {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const pageWidth = viewport.width;
  const pageHeight = viewport.height;
  const opList = await page.getOperatorList();
  const OPS = pdfjsLib.OPS;

  const stack: GraphicsState[] = [];
  let state: GraphicsState = {
    ctm: [1, 0, 0, 1, 0, 0],
    lineWidth: 1,
    strokeColor: '000000',
    fillColor: '000000',
  };

  let textMatrix: Matrix = [1, 0, 0, 1, 0, 0];
  let textLineMatrix: Matrix = [1, 0, 0, 1, 0, 0];
  let textLeading = 0;

  const horizontalLines: HorizontalLineSegment[] = [];
  const verticalLines: VerticalLineSegment[] = [];
  const rawGraphicBoxes: GraphicBox[] = [];
  const coloredTextHints: ColoredTextHint[] = [];

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i];

    switch (fn) {
      case OPS.save:
        stack.push({
          ctm: [...state.ctm] as Matrix,
          lineWidth: state.lineWidth,
          strokeColor: state.strokeColor,
          fillColor: state.fillColor,
        });
        break;

      case OPS.restore:
        if (stack.length > 0) {
          state = stack.pop()!;
        }
        break;

      case OPS.paintFormXObjectBegin:
        stack.push({
          ctm: [...state.ctm] as Matrix,
          lineWidth: state.lineWidth,
          strokeColor: state.strokeColor,
          fillColor: state.fillColor,
        });
        if (Array.isArray(args) && isArrayLikeNumbers(args[0]) && args[0].length >= 6) {
          const m = args[0];
          state.ctm = multiplyMatrix(state.ctm, [m[0], m[1], m[2], m[3], m[4], m[5]]);
        }
        break;

      case OPS.paintFormXObjectEnd:
        if (stack.length > 0) {
          state = stack.pop()!;
        }
        break;

      case OPS.transform:
        if (Array.isArray(args) && args.length >= 6) {
          state.ctm = multiplyMatrix(state.ctm, args as Matrix);
        }
        break;

      case OPS.setLineWidth:
        if (Array.isArray(args) && typeof args[0] === 'number') {
          state.lineWidth = args[0];
        }
        break;

      case OPS.setStrokeRGBColor:
        state.strokeColor = normalizeColorHex(args?.[0]);
        break;

      case OPS.setFillRGBColor:
        state.fillColor = normalizeColorHex(args?.[0]);
        break;

      case OPS.setStrokeGray:
        if (typeof args?.[0] === 'number') {
          const v = Math.round(Math.max(0, Math.min(1, args[0])) * 255)
            .toString(16)
            .padStart(2, '0');
          state.strokeColor = `${v}${v}${v}`.toUpperCase();
        }
        break;

      case OPS.setFillGray:
        if (typeof args?.[0] === 'number') {
          const v = Math.round(Math.max(0, Math.min(1, args[0])) * 255)
            .toString(16)
            .padStart(2, '0');
          state.fillColor = `${v}${v}${v}`.toUpperCase();
        }
        break;

      case OPS.beginText:
        textMatrix = [1, 0, 0, 1, 0, 0];
        textLineMatrix = [1, 0, 0, 1, 0, 0];
        break;

      case OPS.setTextMatrix:
        if (Array.isArray(args) && args.length >= 6) {
          textMatrix = [args[0], args[1], args[2], args[3], args[4], args[5]];
          textLineMatrix = [...textMatrix] as Matrix;
        }
        break;

      case OPS.setLeading:
        if (typeof args?.[0] === 'number') {
          textLeading = args[0];
        }
        break;

      case OPS.moveText:
        if (Array.isArray(args) && args.length >= 2) {
          textLineMatrix = multiplyMatrix(textLineMatrix, [1, 0, 0, 1, args[0], args[1]]);
          textMatrix = [...textLineMatrix] as Matrix;
        }
        break;

      case OPS.setLeadingMoveText:
        if (Array.isArray(args) && args.length >= 2) {
          textLeading = -args[1];
          textLineMatrix = multiplyMatrix(textLineMatrix, [1, 0, 0, 1, args[0], args[1]]);
          textMatrix = [...textLineMatrix] as Matrix;
        }
        break;

      case OPS.nextLine:
        textLineMatrix = multiplyMatrix(textLineMatrix, [1, 0, 0, 1, 0, -textLeading]);
        textMatrix = [...textLineMatrix] as Matrix;
        break;

      case OPS.nextLineShowText:
      case OPS.nextLineSetSpacingShowText:
        textLineMatrix = multiplyMatrix(textLineMatrix, [1, 0, 0, 1, 0, -textLeading]);
        textMatrix = [...textLineMatrix] as Matrix;
        if (state.fillColor !== '000000') {
          const combined = multiplyMatrix(state.ctm, textMatrix);
          coloredTextHints.push({
            x: combined[4],
            y: pageHeight - combined[5],
            color: state.fillColor,
          });
        }
        break;

      case OPS.showText:
      case OPS.showSpacedText:
        if (state.fillColor !== '000000') {
          const combined = multiplyMatrix(state.ctm, textMatrix);
          coloredTextHints.push({
            x: combined[4],
            y: pageHeight - combined[5],
            color: state.fillColor,
          });
        }
        break;

      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject: {
        const p0 = transformPoint(state.ctm, 0, 0, pageHeight);
        const p1 = transformPoint(state.ctm, 1, 0, pageHeight);
        const p2 = transformPoint(state.ctm, 0, 1, pageHeight);
        const p3 = transformPoint(state.ctm, 1, 1, pageHeight);
        const xs = [p0.x, p1.x, p2.x, p3.x];
        const ys = [p0.y, p1.y, p2.y, p3.y];
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        const w = maxX - minX;
        const h = maxY - minY;
        if (w >= 8 && h >= 8 && !(w > pageWidth * 0.92 && h > pageHeight * 0.92)) {
          rawGraphicBoxes.push({ x: minX, y: minY, width: w, height: h });
        }
        break;
      }

      case OPS.constructPath: {
        if (!Array.isArray(args) || args.length < 2) break;
        const pathOp = args[0] as number;
        const dataWrapper = args[1] as unknown[];
        const rawDrawOps =
          dataWrapper && typeof (dataWrapper as ArrayLike<unknown>).length === 'number'
            ? dataWrapper[0]
            : undefined;
        const drawOps = isArrayLikeNumbers(rawDrawOps) ? rawDrawOps : undefined;
        const minMax = args[2] as ArrayLike<number> | undefined;

        const isStroke =
          pathOp === OPS.stroke ||
          pathOp === OPS.closeStroke ||
          pathOp === OPS.fillStroke ||
          pathOp === OPS.eoFillStroke ||
          pathOp === OPS.closeFillStroke ||
          pathOp === OPS.closeEOFillStroke;

        const isFill =
          pathOp === OPS.fill ||
          pathOp === OPS.eoFill ||
          pathOp === OPS.fillStroke ||
          pathOp === OPS.eoFillStroke ||
          pathOp === OPS.closeFillStroke ||
          pathOp === OPS.closeEOFillStroke;

        if (!isStroke && !isFill) break;

        const scaleX = Math.hypot(state.ctm[0], state.ctm[1]) || 1;
        const scaleY = Math.hypot(state.ctm[2], state.ctm[3]) || 1;
        const effLineW = Math.max(0.5, state.lineWidth * ((scaleX + scaleY) / 2));

        let hasCurves = false;
        const subpaths: { x: number; y: number }[][] = [];
        let currentSubpath: { x: number; y: number }[] = [];

        if (drawOps) {
          for (let k = 0; k < drawOps.length; ) {
            const cmd = drawOps[k++];
            if (cmd === DrawOPS.moveTo) {
              if (currentSubpath.length > 0) subpaths.push(currentSubpath);
              const pt = transformPoint(state.ctm, drawOps[k++], drawOps[k++], pageHeight);
              currentSubpath = [pt];
            } else if (cmd === DrawOPS.lineTo) {
              const pt = transformPoint(state.ctm, drawOps[k++], drawOps[k++], pageHeight);
              currentSubpath.push(pt);
            } else if (cmd === DrawOPS.curveTo) {
              hasCurves = true;
              k += 4;
              const pt = transformPoint(state.ctm, drawOps[k++], drawOps[k++], pageHeight);
              currentSubpath.push(pt);
            } else if (cmd === DrawOPS.quadraticCurveTo) {
              hasCurves = true;
              k += 2;
              const pt = transformPoint(state.ctm, drawOps[k++], drawOps[k++], pageHeight);
              currentSubpath.push(pt);
            } else if (cmd === DrawOPS.closePath) {
              if (currentSubpath.length > 1) {
                currentSubpath.push({ ...currentSubpath[0] });
              }
              subpaths.push(currentSubpath);
              currentSubpath = [];
            } else {
              break;
            }
          }
          if (currentSubpath.length > 0) subpaths.push(currentSubpath);
        }

        // Handle thin filled rectangles across ALL subpaths (handles batched table borders & rules)
        if (isFill && !hasCurves) {
          for (const sub of subpaths) {
            if (sub.length < 4) continue;
            const xs = sub.map((p) => p.x);
            const ys = sub.map((p) => p.y);
            const minX = Math.min(...xs);
            const maxX = Math.max(...xs);
            const minY = Math.min(...ys);
            const maxY = Math.max(...ys);
            const w = maxX - minX;
            const h = maxY - minY;

            if (h > 0 && h <= 6 && w >= 12) {
              horizontalLines.push({
                x1: minX,
                x2: maxX,
                y: (minY + maxY) / 2,
                thickness: Math.max(0.75, h),
                color: state.fillColor,
              });
            } else if (w > 0 && w <= 6 && h >= 10) {
              verticalLines.push({
                x: (minX + maxX) / 2,
                y1: minY,
                y2: maxY,
                thickness: Math.max(0.75, w),
                color: state.fillColor,
              });
            }
          }
        }

        if (isStroke) {
          for (const path of subpaths) {
            for (let p = 0; p < path.length - 1; p++) {
              const a = path[p];
              const b = path[p + 1];
              const dx = Math.abs(b.x - a.x);
              const dy = Math.abs(b.y - a.y);

              if (dy <= 1.2 && dx >= 6) {
                horizontalLines.push({
                  x1: Math.min(a.x, b.x),
                  x2: Math.max(a.x, b.x),
                  y: (a.y + b.y) / 2,
                  thickness: effLineW,
                  color: state.strokeColor,
                });
              } else if (dx <= 1.2 && dy >= 6) {
                verticalLines.push({
                  x: (a.x + b.x) / 2,
                  y1: Math.min(a.y, b.y),
                  y2: Math.max(a.y, b.y),
                  thickness: effLineW,
                  color: state.strokeColor,
                });
              }
            }
          }
        }

        if (hasCurves && minMax && minMax.length >= 4) {
          const c0 = transformPoint(state.ctm, minMax[0], minMax[1], pageHeight);
          const c1 = transformPoint(state.ctm, minMax[2], minMax[3], pageHeight);
          const minX = Math.min(c0.x, c1.x);
          const maxX = Math.max(c0.x, c1.x);
          const minY = Math.min(c0.y, c1.y);
          const maxY = Math.max(c0.y, c1.y);
          const w = maxX - minX;
          const h = maxY - minY;
          if (w >= 4 && h >= 4 && w < pageWidth * 0.7 && h < pageHeight * 0.7) {
            rawGraphicBoxes.push({ x: minX, y: minY, width: w, height: h });
          }
        }
        break;
      }
    }
  }

  const mergedGraphics = mergeOverlappingBoxes(rawGraphicBoxes, 14);

  return {
    horizontalLines,
    verticalLines,
    graphicBoxes: mergedGraphics,
    coloredTextHints,
  };
}

function mergeOverlappingBoxes(boxes: GraphicBox[], tolerance: number): GraphicBox[] {
  const result = boxes.map((b) => ({ ...b }));
  let changed = true;

  while (changed) {
    changed = false;
    for (let i = 0; i < result.length; i++) {
      for (let j = i + 1; j < result.length; j++) {
        const a = result[i];
        const b = result[j];
        const overlapX =
          a.x - tolerance <= b.x + b.width && a.x + a.width + tolerance >= b.x;
        const overlapY =
          a.y - tolerance <= b.y + b.height && a.y + a.height + tolerance >= b.y;

        if (overlapX && overlapY) {
          const minX = Math.min(a.x, b.x);
          const minY = Math.min(a.y, b.y);
          const maxX = Math.max(a.x + a.width, b.x + b.width);
          const maxY = Math.max(a.y + a.height, b.y + b.height);
          result[i] = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
          result.splice(j, 1);
          changed = true;
          break;
        }
      }
      if (changed) break;
    }
  }

  return result;
}

export async function extractPositionedTextFromPage(
  pdf: LoadedPdf,
  pageNumber: number
): Promise<{ items: PositionedTextItem[]; pageWidth: number; pageHeight: number }> {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const textContent = await page.getTextContent();
  const items: PositionedTextItem[] = [];

  for (const rawItem of textContent.items) {
    if (!('str' in rawItem)) continue;
    const item = rawItem as TextItem;
    if (!item.str) continue;

    const tx = item.transform;
    const fontSize = Math.hypot(tx[0], tx[1]) || Math.abs(item.height) || 11;
    const x = tx[4];
    const y = viewport.height - tx[5];
    const styleObj = textContent.styles[item.fontName];
    const combinedFontName = `${item.fontName} ${styleObj?.fontFamily ?? ''}`.toLowerCase();

    items.push({
      str: item.str,
      x,
      y,
      width: item.width,
      height: item.height || fontSize,
      fontSize,
      fontName: item.fontName,
      fontFamily: mapFontFamily(styleObj?.fontFamily ?? item.fontName),
      isBold: /bold|black|heavy|semibold|demi/.test(combinedFontName),
      isItalic: /italic|oblique/.test(combinedFontName),
    });
  }

  // Propagate whitespace-only items onto the preceding visible item as hasSpaceAfter
  const filtered: PositionedTextItem[] = [];
  for (const it of items) {
    if (it.str.trim().length === 0) {
      if (filtered.length > 0 && it.str.length > 0) {
        const prev = filtered[filtered.length - 1];
        if (Math.abs(prev.y - it.y) <= Math.max(3, prev.fontSize * 0.5)) {
          prev.hasSpaceAfter = true;
        }
      }
      continue;
    }
    if (/\s$/.test(it.str)) {
      it.hasSpaceAfter = true;
    }
    filtered.push(it);
  }

  return {
    items: filtered,
    pageWidth: viewport.width,
    pageHeight: viewport.height,
  };
}
