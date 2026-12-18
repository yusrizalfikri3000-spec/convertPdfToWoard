import {
  Document,
  FrameAnchorType,
  FrameWrap,
  HeadingLevel,
  HorizontalPositionRelativeFrom,
  ImageRun,
  LineRuleType,
  Packer,
  Paragraph,
  TextRun,
  TextWrappingType,
  UnderlineType,
  VerticalPositionRelativeFrom,
} from 'docx';
import type { ISectionOptions, Table } from 'docx';
import { PDFDocument } from 'pdf-lib';
import type {
  ConversionResult,
  PositionedTextItem,
  ProgressCallback,
  TextLine,
} from '../types/converter';
import { canvasToBlob, parsePageRanges, stripExtension } from '../utils/fileHelpers';
import { checkOfficeBackend, convertViaOfficeBackend } from './officeApi';
import {
  extractPageGraphics,
  extractPositionedTextFromPage,
  loadPdfFromFile,
  renderPdfBackgroundWithoutText,
  renderPdfPageToCanvas,
} from './pdfCore';
import type { ColoredTextHint } from './pdfCore';
import { detectParagraphsFromLines, groupItemsIntoLines } from './pdfLayoutParser';
import { ptToTwip, reconstructWordPageElements } from './pdfWordReconstructor';

export interface PdfToWordOptions {
  mode: 'office-native' | 'layout' | 'exact-frame' | 'text' | 'image';
  pageRange: string;
}

function applyTextColorAndUnderlines(
  items: PositionedTextItem[],
  horizontalLines: { x1: number; x2: number; y: number; color: string }[],
  coloredHints: ColoredTextHint[]
): void {
  for (const item of items) {
    const itemW = item.width > 0 ? item.width : item.str.length * item.fontSize * 0.45;
    const itemEnd = item.x + itemW;

    // Match non-black text color from PDF operator stream
    if (!item.color && coloredHints.length > 0) {
      let bestColor: string | undefined;
      let bestDist = Infinity;
      for (const hint of coloredHints) {
        const dy = Math.abs(hint.y - item.y);
        const dx = Math.abs(hint.x - item.x);
        if (dy <= 4 && dx <= itemW + 18) {
          const dist = dy * 4 + dx;
          if (dist < bestDist) {
            bestDist = dist;
            bestColor = hint.color;
          }
        }
      }
      if (bestColor) {
        item.color = bestColor;
      }
    }

    // Match underline strokes right below baseline
    for (const h of horizontalLines) {
      const dy = h.y - item.y;
      if (
        dy >= -1 &&
        dy <= 5 &&
        h.x2 - h.x1 <= Math.max(200, itemW + 16) &&
        h.x1 >= item.x - 6 &&
        h.x2 <= itemEnd + 8
      ) {
        item.isUnderline = true;
        if (h.color && h.color !== '000000') {
          item.color = h.color;
        } else if (!item.color && /@|http|www\.|https?:/i.test(item.str)) {
          item.color = '0563C1';
        }
      }
    }
  }
}

function splitLineByGaps(line: TextLine): TextLine[] {
  const items = line.items;
  if (!items || items.length < 2) return [line];

  const sorted = [...items].sort((a, b) => a.x - b.x);
  const groups: PositionedTextItem[][] = [[sorted[0]]];
  const firstW =
    sorted[0].width > 0 ? sorted[0].width : sorted[0].str.length * sorted[0].fontSize * 0.45;
  let prevEnd = sorted[0].x + firstW;

  for (let i = 1; i < sorted.length; i++) {
    const item = sorted[i];
    const gap = item.x - prevEnd;
    if (gap >= Math.max(10, item.fontSize * 1.05)) {
      groups.push([item]);
    } else {
      groups[groups.length - 1].push(item);
    }
    const itemW = item.width > 0 ? item.width : item.str.length * item.fontSize * 0.45;
    prevEnd = Math.max(prevEnd, item.x + itemW);
  }

  return groups.flatMap((g) => groupItemsIntoLines(g));
}

function buildFrameRuns(line: TextLine): TextRun[] {
  const items = line.items;
  if (!items || items.length === 0) {
    return [
      new TextRun({
        text: line.text,
        bold: line.isBold,
        italics: line.isItalic,
        size: Math.max(12, Math.round(line.fontSize * 2)),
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
      if (gap > spaceThreshold && !prevEndedWithSpace && !item.str.startsWith(' ')) {
        prefix = ' ';
      }
    }

    const text = `${prefix}${item.str}`;
    runs.push(
      new TextRun({
        text,
        bold: item.isBold,
        italics: item.isItalic,
        underline: item.isUnderline ? { type: UnderlineType.SINGLE } : undefined,
        color: item.color && item.color !== '000000' ? item.color : undefined,
        size: Math.max(12, Math.round(item.fontSize * 2)),
        font: item.fontFamily ?? 'Arial',
      })
    );
    prevEndedWithSpace = /\s$/.test(text);
    const itemW = item.width > 0 ? item.width : item.str.length * item.fontSize * 0.45;
    prevEnd = Math.max(prevEnd, item.x + itemW);
  }
  return runs;
}

async function buildFullPageImageSection(
  pdf: Awaited<ReturnType<typeof loadPdfFromFile>>,
  pageNum: number,
  pageWidth: number,
  pageHeight: number
): Promise<ISectionOptions> {
  const canvas = await renderPdfPageToCanvas(pdf, pageNum, 2.2);
  const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.93);
  const imgBytes = new Uint8Array(await jpgBlob.arrayBuffer());

  const widthPx = Math.round((pageWidth * 96) / 72);
  const heightPx = Math.round((pageHeight * 96) / 72);

  return {
    properties: {
      page: {
        size: {
          width: ptToTwip(pageWidth),
          height: ptToTwip(pageHeight),
        },
        margin: { top: 0, right: 0, bottom: 0, left: 0 },
      },
    },
    children: [
      new Paragraph({
        spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
        children: [
          new ImageRun({
            data: imgBytes,
            transformation: { width: widthPx, height: heightPx },
            type: 'jpg',
          }),
        ],
      }),
    ],
  };
}

export async function convertPdfToWord(
  file: File,
  options: PdfToWordOptions,
  onProgress?: ProgressCallback
): Promise<ConversionResult> {
  if (options.mode === 'office-native') {
    onProgress?.(10, 'Memeriksa koneksi Microsoft Word Engine lokal...');
    const backendReady = await checkOfficeBackend();

    if (backendReady) {
      let payloadBlob: Blob = file;
      const trimmedRange = options.pageRange.trim();

      if (trimmedRange) {
        onProgress?.(22, 'Memotong rentang halaman PDF...');
        const srcBytes = await file.arrayBuffer();
        const srcDoc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
        const selected = parsePageRanges(trimmedRange, srcDoc.getPageCount());
        const trimmedDoc = await PDFDocument.create();
        const copied = await trimmedDoc.copyPages(
          srcDoc,
          selected.map((p) => p - 1)
        );
        for (const p of copied) trimmedDoc.addPage(p);
        const outBytes = await trimmedDoc.save();
        payloadBlob = new Blob([outBytes.slice().buffer], { type: 'application/pdf' });
      }

      onProgress?.(45, 'Mengonversi PDF dengan Office / Cloud Engine...');
      const { blob, engine } = await convertViaOfficeBackend('pdf-to-word', payloadBlob, file.name);
      onProgress?.(100, 'Selesai!');
      const engineLabel =
        engine === 'microsoft-office-com'
          ? 'Microsoft Word Engine'
          : 'Cloud Engine (pdf2docx)';
      return {
        blob,
        filename: `${stripExtension(file.name)}.docx`,
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        summary: `PDF berhasil dikonversi menggunakan ${engineLabel} (tata letak mengalir & presisi penuh).`,
      };
    }

    onProgress?.(12, 'Engine Microsoft Word tidak aktif — beralih ke mode browser...');
  }

  onProgress?.(5, 'Membuka dokumen PDF...');
  const pdf = await loadPdfFromFile(file);

  try {
    const pages = parsePageRanges(options.pageRange, pdf.numPages);
    const sections: ISectionOptions[] = [];
    let scanPagesCount = 0;
    let structuredPagesCount = 0;

    for (let idx = 0; idx < pages.length; idx++) {
      const pageNum = pages[idx];
      onProgress?.(
        Math.round(10 + ((idx + 0.5) / pages.length) * 78),
        `Mengonversi halaman ${pageNum} (${idx + 1}/${pages.length})...`
      );

      const pageProxy = await pdf.getPage(pageNum);
      const viewport = pageProxy.getViewport({ scale: 1 });
      const pageWidth = viewport.width;
      const pageHeight = viewport.height;

      if (options.mode === 'image') {
        scanPagesCount++;
        sections.push(await buildFullPageImageSection(pdf, pageNum, pageWidth, pageHeight));
        continue;
      }

      const { items } = await extractPositionedTextFromPage(pdf, pageNum);
      const nonEmptyItems = items.filter((it) => it.str.trim().length > 0);

      if (nonEmptyItems.length === 0) {
        scanPagesCount++;
        sections.push(await buildFullPageImageSection(pdf, pageNum, pageWidth, pageHeight));
        continue;
      }

      if (options.mode === 'text') {
        structuredPagesCount++;
        const lines = groupItemsIntoLines(items);
        const paragraphs = detectParagraphsFromLines(lines);
        const children: Paragraph[] = paragraphs.map((para) => {
          if (para.kind === 'h1') {
            return new Paragraph({
              heading: HeadingLevel.HEADING_1,
              spacing: { before: 200, after: 100 },
              children: [new TextRun({ text: para.text, bold: true })],
            });
          }
          if (para.kind === 'h2') {
            return new Paragraph({
              heading: HeadingLevel.HEADING_2,
              spacing: { before: 160, after: 80 },
              children: [new TextRun({ text: para.text, bold: true })],
            });
          }
          return new Paragraph({
            spacing: { after: 110 },
            children: [
              new TextRun({
                text: para.text,
                bold: para.isBold,
                italics: para.isItalic,
                size: 22,
              }),
            ],
          });
        });

        sections.push({
          properties: {
            page: {
              size: { width: ptToTwip(pageWidth), height: ptToTwip(pageHeight) },
              margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 },
            },
          },
          children,
        });
        continue;
      }

      if (options.mode === 'exact-frame') {
        structuredPagesCount++;
        const [graphics, bgCanvas] = await Promise.all([
          extractPageGraphics(pdf, pageNum),
          renderPdfBackgroundWithoutText(pdf, pageNum, 2.5),
        ]);

        applyTextColorAndUnderlines(
          nonEmptyItems,
          graphics.horizontalLines,
          graphics.coloredTextHints
        );

        const bgBlob = await canvasToBlob(bgCanvas, 'image/png', 1);
        const bgBytes = new Uint8Array(await bgBlob.arrayBuffer());
        const pageWidthPx = Math.round((pageWidth * 96) / 72);
        const pageHeightPx = Math.round((pageHeight * 96) / 72);

        const bgParagraph = new Paragraph({
          spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
          children: [
            new ImageRun({
              data: bgBytes,
              transformation: { width: pageWidthPx, height: pageHeightPx },
              type: 'png',
              floating: {
                behindDocument: true,
                allowOverlap: true,
                horizontalPosition: {
                  relative: HorizontalPositionRelativeFrom.PAGE,
                  offset: 0,
                },
                verticalPosition: {
                  relative: VerticalPositionRelativeFrom.PAGE,
                  offset: 0,
                },
                wrap: { type: TextWrappingType.NONE },
              },
            }),
            new TextRun({ text: '', size: 2 }),
          ],
        });

        const baseLines = groupItemsIntoLines(nonEmptyItems);
        const frameLines = baseLines.flatMap((l) => splitLineByGaps(l));

        const frameParagraphs = frameLines.map((line, lineIdx) => {
          const rawLineW = Math.max(
            8,
            (line.xEnd ?? line.xStart + line.text.length * line.fontSize * 0.48) - line.xStart
          );

          // Check if another segment sits to the right on the same Y baseline
          let nextRightX: number | undefined;
          for (let j = 0; j < frameLines.length; j++) {
            if (j === lineIdx) continue;
            const other = frameLines[j];
            if (
              Math.abs(other.y - line.y) <= line.fontSize * 0.55 &&
              other.xStart > line.xStart + rawLineW - 4
            ) {
              if (nextRightX === undefined || other.xStart < nextRightX) {
                nextRightX = other.xStart;
              }
            }
          }

          const desiredW = rawLineW * 1.15 + 24;
          const frameWidthPt =
            nextRightX !== undefined
              ? Math.max(rawLineW + 6, Math.min(nextRightX - line.xStart - 2, desiredW))
              : Math.min(pageWidth - line.xStart - 6, desiredW);

          const yTop = Math.max(0, line.y - line.fontSize * 0.94);

          return new Paragraph({
            spacing: {
              before: 0,
              after: 0,
              line: Math.round(line.fontSize * 20),
              lineRule: LineRuleType.AT_LEAST,
            },
            frame: {
              type: 'absolute',
              position: {
                x: ptToTwip(Math.max(0, line.xStart)),
                y: ptToTwip(yTop),
              },
              anchor: {
                horizontal: FrameAnchorType.PAGE,
                vertical: FrameAnchorType.PAGE,
              },
              space: { horizontal: 0, vertical: 0 },
              width: ptToTwip(Math.max(12, frameWidthPt)),
              wrap: FrameWrap.NONE,
            },
            children: buildFrameRuns(line),
          });
        });

        sections.push({
          properties: {
            page: {
              size: { width: ptToTwip(pageWidth), height: ptToTwip(pageHeight) },
              margin: { top: 0, right: 0, bottom: 0, left: 0 },
            },
          },
          children: [bgParagraph, ...frameParagraphs],
        });
        continue;
      }

      // 'layout' mode (Unified Precision + Flowing Native Word Elements)
      structuredPagesCount++;
      const [graphics, renderedCanvas] = await Promise.all([
        extractPageGraphics(pdf, pageNum),
        renderPdfPageToCanvas(pdf, pageNum, 2.5),
      ]);

      applyTextColorAndUnderlines(
        nonEmptyItems,
        graphics.horizontalLines,
        graphics.coloredTextHints
      );

      const xsMin = [
        ...nonEmptyItems.map((i) => i.x),
        ...graphics.graphicBoxes.map((b) => b.x),
        ...graphics.horizontalLines.map((h) => h.x1),
      ];
      const xsMax = [
        ...nonEmptyItems.map(
          (i) => i.x + (i.width > 0 ? i.width : i.str.length * i.fontSize * 0.45)
        ),
        ...graphics.graphicBoxes.map((b) => b.x + b.width),
        ...graphics.horizontalLines.map((h) => h.x2),
      ];
      const ysMin = [
        ...nonEmptyItems.map((i) => i.y - i.fontSize * 0.85),
        ...graphics.graphicBoxes.map((b) => b.y),
      ];

      const minX = Math.min(...xsMin);
      const maxX = Math.max(...xsMax);
      const minY = Math.min(...ysMin);

      const marginLeftPt = Math.max(20, Math.min(72, Math.floor(minX)));
      const marginRightPt = Math.max(20, Math.min(72, Math.floor(pageWidth - maxX) - 2));
      const marginTopPt = Math.max(20, Math.min(68, Math.floor(minY)));
      const marginBottomPt = 24;

      const elements: (Paragraph | Table)[] = await reconstructWordPageElements({
        pageWidth,
        pageHeight,
        marginLeftPt,
        marginRightPt,
        marginTopPt,
        items: nonEmptyItems,
        graphics,
        renderedCanvas,
      });

      sections.push({
        properties: {
          page: {
            size: {
              width: ptToTwip(pageWidth),
              height: ptToTwip(pageHeight),
            },
            margin: {
              top: ptToTwip(marginTopPt),
              right: ptToTwip(marginRightPt),
              bottom: ptToTwip(marginBottomPt),
              left: ptToTwip(marginLeftPt),
            },
          },
        },
        children: elements.length > 0 ? elements : [new Paragraph({ children: [] })],
      });
    }

    onProgress?.(92, 'Menyusun file Microsoft Word (.docx)...');
    const doc = new Document({ sections });
    const blob = await Packer.toBlob(doc);
    const filename = `${stripExtension(file.name)}.docx`;

    let summary = `${pages.length} halaman PDF berhasil dikonversi ke Word (.docx).`;
    if (options.mode === 'exact-frame' && structuredPagesCount > 0) {
      summary = `${structuredPagesCount} halaman dikonversi identik dengan tata letak PDF ke Word (.docx).`;
    } else if (options.mode === 'layout' && structuredPagesCount > 0) {
      summary = `${structuredPagesCount} halaman dikonversi dengan tabel Word, kop surat, dan paragraf mengalir bebas edit ke Word (.docx).`;
    } else if (scanPagesCount > 0 && structuredPagesCount === 0) {
      summary = `${scanPagesCount} halaman PDF dirender sebagai halaman gambar di Word (.docx).`;
    }

    onProgress?.(100, 'Selesai!');
    return {
      blob,
      filename,
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      summary,
    };
  } finally {
    await pdf.destroy();
  }
}
