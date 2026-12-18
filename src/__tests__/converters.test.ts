import { describe, expect, it } from 'vitest';
import { PDFDocument, rgb } from 'pdf-lib';
import * as XLSX from 'xlsx';
import {
  Document,
  FrameAnchorType,
  FrameWrap,
  HorizontalPositionRelativeFrom,
  ImageRun,
  LineRuleType,
  Packer,
  Paragraph,
  TextRun,
  TextWrappingType,
  VerticalPositionRelativeFrom,
} from 'docx';
import JSZip from 'jszip';
import {
  detectParagraphsFromLines,
  extractTableGridFromItems,
  groupItemsIntoLines,
} from '../converters/pdfLayoutParser';
import { mergePdfFiles, splitPdfFile } from '../converters/pdfOrganize';
import { detectTablesAndRules } from '../converters/pdfTableDetector';
import { reconstructWordPageElements } from '../converters/pdfWordReconstructor';
import type {
  HorizontalLineSegment,
  PositionedTextItem,
  VerticalLineSegment,
} from '../types/converter';
import { formatBytes, parseCsvToRows, parsePageRanges } from '../utils/fileHelpers';

function makeItem(
  str: string,
  x: number,
  y: number,
  fontSize = 11,
  opts: Partial<PositionedTextItem> = {}
): PositionedTextItem {
  return {
    str,
    x,
    y,
    width: str.length * fontSize * 0.5,
    height: fontSize,
    fontSize,
    fontName: opts.fontName ?? 'Helvetica',
    isBold: opts.isBold ?? false,
    isItalic: opts.isItalic ?? false,
  };
}

async function createSamplePdfFile(name: string, pageCount: number): Promise<File> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([400, 600]);
    page.drawText(`Halaman ${i + 1}`, { x: 40, y: 540, size: 16 });
  }
  const bytes = await doc.save();
  return new File([bytes.slice().buffer], name, { type: 'application/pdf' });
}

describe('fileHelpers', () => {
  it('parses page ranges accurately and rejects invalid bounds', () => {
    expect(parsePageRanges('', 4)).toEqual([1, 2, 3, 4]);
    expect(parsePageRanges('1-3, 5', 6)).toEqual([1, 2, 3, 5]);
    expect(parsePageRanges('3, 1-2, 2', 5)).toEqual([1, 2, 3]);
    expect(() => parsePageRanges('4-2', 5)).toThrow();
    expect(() => parsePageRanges('1, 9', 5)).toThrow();
    expect(() => parsePageRanges('abc', 5)).toThrow();
  });

  it('parses CSV rows with quoted fields and commas', () => {
    const csv = 'Nama,Alamat,Total\r\n"Budi, S.Kom","Jl. Mawar ""No. 1""",15000\nSiti,Bandung,25000';
    expect(parseCsvToRows(csv)).toEqual([
      ['Nama', 'Alamat', 'Total'],
      ['Budi, S.Kom', 'Jl. Mawar "No. 1"', '15000'],
      ['Siti', 'Bandung', '25000'],
    ]);
  });

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
  });
});

describe('pdfLayoutParser', () => {
  it('groups items into horizontal lines and detects headings vs body', () => {
    const items: PositionedTextItem[] = [
      makeItem('Laporan Bulanan', 50, 40, 20, { isBold: true }),
      makeItem('Ringkasan', 50, 80, 14, { isBold: true }),
      makeItem('Penjualan', 50, 110, 11),
      makeItem('meningkat', 112, 110, 11),
      makeItem('bulan ini.', 50, 125, 11),
    ];

    const lines = groupItemsIntoLines(items);
    expect(lines).toHaveLength(4);
    expect(lines[2].text).toBe('Penjualan meningkat');

    const paras = detectParagraphsFromLines(lines);
    expect(paras[0].kind).toBe('h1');
    expect(paras[0].text).toBe('Laporan Bulanan');
    expect(paras[1].kind).toBe('h2');
    expect(paras[2].kind).toBe('body');
    expect(paras[2].text).toBe('Penjualan meningkat bulan ini.');
  });

  it('aligns multi-column PDF text into Excel grid columns including sparse rows', () => {
    const items: PositionedTextItem[] = [
      makeItem('Produk', 40, 40, 11),
      makeItem('Qty', 200, 40, 11),
      makeItem('Harga', 320, 40, 11),
      // Row 2 has all 3 columns
      makeItem('Kertas A4', 40, 62, 11),
      makeItem('10', 202, 62, 11),
      makeItem('50000', 322, 62, 11),
      // Row 3 omits Qty column (sparse!)
      makeItem('Total', 40, 84, 11),
      makeItem('50000', 320, 84, 11),
    ];

    const grid = extractTableGridFromItems(items);
    expect(grid).toEqual([
      ['Produk', 'Qty', 'Harga'],
      ['Kertas A4', '10', '50000'],
      ['Total', '', '50000'],
    ]);
  });
});

describe('PDF organize & binary packaging', () => {
  it('merges multiple PDFs and splits by range and ZIP', async () => {
    const pdfA = await createSamplePdfFile('dok-a.pdf', 2);
    const pdfB = await createSamplePdfFile('dok-b.pdf', 3);

    const merged = await mergePdfFiles([pdfA, pdfB]);
    expect(merged.filename).toBe('dok-a-gabungan.pdf');
    const mergedDoc = await PDFDocument.load(await merged.blob.arrayBuffer());
    expect(mergedDoc.getPageCount()).toBe(5);

    const mergedFile = new File([await merged.blob.arrayBuffer()], merged.filename, {
      type: 'application/pdf',
    });

    const splitRange = await splitPdfFile(mergedFile, { mode: 'range', rangeText: '2-4' });
    const splitDoc = await PDFDocument.load(await splitRange.blob.arrayBuffer());
    expect(splitDoc.getPageCount()).toBe(3);

    const splitZip = await splitPdfFile(mergedFile, { mode: 'all-zip', rangeText: '' });
    expect(splitZip.mimeType).toBe('application/zip');
    expect(splitZip.blob.size).toBeGreaterThan(200);
  });

  it('produces valid DOCX and XLSX blobs', async () => {
    const doc = new Document({
      sections: [{ children: [new Paragraph({ children: [new TextRun('Halo MudahSaja')] })] }],
    });
    const docxBlob = await Packer.toBlob(doc);
    expect(docxBlob.size).toBeGreaterThan(500);

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([['Col1', 'Col2'], ['A', '100']]);
    XLSX.utils.book_append_sheet(wb, ws, 'Data');
    const xlsxBuf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    expect(xlsxBuf.byteLength).toBeGreaterThan(500);

    const parsedWb = XLSX.read(xlsxBuf, { type: 'array' });
    expect(parsedWb.SheetNames).toEqual(['Data']);
    const parsedRows = XLSX.utils.sheet_to_json<string[]>(parsedWb.Sheets.Data, { header: 1 });
    expect(parsedRows).toEqual([
      ['Col1', 'Col2'],
      ['A', '100'],
    ]);
  });

  it('extracts positioned text from a real pdf-lib PDF using pdfjs-dist and converts to Excel grid', async () => {
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await PDFDocument.create();
    const page = doc.addPage([500, 400]);
    page.drawText('Nama', { x: 40, y: 350, size: 12 });
    page.drawText('Divisi', { x: 200, y: 350, size: 12 });
    page.drawText('Gaji', { x: 340, y: 350, size: 12 });
    page.drawText('Andi', { x: 40, y: 325, size: 12 });
    page.drawText('Operasional', { x: 200, y: 325, size: 12 });
    page.drawText('7500000', { x: 340, y: 325, size: 12 });

    const pdfBytes = await doc.save();
    const loaded = await pdfjsLib.getDocument({ data: pdfBytes, verbosity: 0 }).promise;
    const pdfPage = await loaded.getPage(1);
    const viewport = pdfPage.getViewport({ scale: 1 });
    const textContent = await pdfPage.getTextContent();

    const items: PositionedTextItem[] = textContent.items
      .filter((it): it is typeof it & { str: string; transform: number[]; width: number; height: number; fontName: string } => 'str' in it)
      .map((it) => {
        const fontSize = Math.hypot(it.transform[0], it.transform[1]) || 12;
        return {
          str: it.str,
          x: it.transform[4],
          y: viewport.height - it.transform[5],
          width: it.width,
          height: it.height || fontSize,
          fontSize,
          fontName: it.fontName,
          isBold: false,
          isItalic: false,
        };
      });

    const grid = extractTableGridFromItems(items);
    await loaded.destroy();

    expect(grid).toEqual([
      ['Nama', 'Divisi', 'Gaji'],
      ['Andi', 'Operasional', '7500000'],
    ]);
  });

  it('detects bordered tables with merged columns and separates standalone Kop rules', () => {
    const hLines: HorizontalLineSegment[] = [
      // Standalone Kop Surat rule at y=98
      { x1: 80, x2: 520, y: 98, thickness: 2, color: '000000' },
      // Bordered 3-col table: rowYs = [200, 225, 250, 290]
      { x1: 90, x2: 500, y: 200, thickness: 0.75, color: '000000' },
      { x1: 90, x2: 500, y: 225, thickness: 0.75, color: '000000' },
      { x1: 90, x2: 500, y: 250, thickness: 0.75, color: '000000' },
      { x1: 90, x2: 500, y: 290, thickness: 0.75, color: '000000' },
    ];
    const vLines: VerticalLineSegment[] = [
      // Left and right outer edges span full table height (200..290)
      { x: 90, y1: 200, y2: 290, thickness: 0.75, color: '000000' },
      { x: 500, y1: 200, y2: 290, thickness: 0.75, color: '000000' },
      // Col 1 divider (x=170) spans full height
      { x: 170, y1: 200, y2: 290, thickness: 0.75, color: '000000' },
      // Col 2 divider (x=380) exists on row 0 (200..225) and row 2 (250..290), NOT row 1 (merged!)
      { x: 380, y1: 200, y2: 225, thickness: 0.75, color: '000000' },
      { x: 380, y1: 250, y2: 290, thickness: 0.75, color: '000000' },
    ];

    const items: PositionedTextItem[] = [
      makeItem('Akun', 115, 216, 10, { isBold: true }),
      makeItem('Rincian', 250, 216, 10, { isBold: true }),
      makeItem('Jumlah', 420, 216, 10, { isBold: true }),
      // Row 1: merged columns 1 & 2
      makeItem('521213', 98, 240, 10),
      makeItem('Belanja Honor Output Kegiatan', 178, 240, 10),
      // Row 2: multi-line cell
      makeItem('Honor petugas pendataan', 178, 265, 10),
      makeItem('Jasa Akomodasi Bulanan', 178, 280, 10),
      makeItem('39.600.000', 390, 265, 10),
    ];

    const res = detectTablesAndRules(hLines, vLines, items);
    expect(res.standaloneHorizontalLines).toHaveLength(1);
    expect(res.standaloneHorizontalLines[0].y).toBeCloseTo(98, 1);

    expect(res.tables).toHaveLength(1);
    const tbl = res.tables[0];
    expect(tbl.colWidthsPt).toEqual([80, 210, 120]);
    expect(tbl.rows).toHaveLength(3);
    // Header row centered
    expect(tbl.rows[0][0].alignment).toBe('center');
    // Row 1 cell 1 spans 2 columns
    expect(tbl.rows[1][1].colSpan).toBe(2);
    expect(tbl.rows[1][1].lines[0].text).toBe('Belanja Honor Output Kegiatan');
    expect(tbl.rows[1][2].skipped).toBe(true);
    // Row 2 multi-line cell
    expect(tbl.rows[2][1].lines.map((l) => l.text)).toEqual([
      'Honor petugas pendataan',
      'Jasa Akomodasi Bulanan',
    ]);
  });

  it('extracts Float32Array lines & bordered tables from a real pdf-lib PDF via pdfjs-dist', async () => {
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);

    // Kop Surat thick horizontal bar (filled thin rectangle)
    page.drawRectangle({ x: 80, y: 740, width: 450, height: 2.5, color: rgb(0, 0, 0) });

    // Bordered 3-col table: x=[90, 170, 380, 500], y(pdf)=[600, 575, 550, 515]
    const ys = [600, 575, 550, 515];
    for (const y of ys) {
      page.drawLine({ start: { x: 90, y }, end: { x: 500, y }, thickness: 0.75, color: rgb(0, 0, 0) });
    }
    // Outer left/right & col 1 divider full height
    for (const x of [90, 170, 500]) {
      page.drawLine({ start: { x, y: 515 }, end: { x, y: 600 }, thickness: 0.75, color: rgb(0, 0, 0) });
    }
    // Col 2 divider omitted on middle row (550..575) to test merged column
    page.drawLine({ start: { x: 380, y: 575 }, end: { x: 380, y: 600 }, thickness: 0.75, color: rgb(0, 0, 0) });
    page.drawLine({ start: { x: 380, y: 515 }, end: { x: 380, y: 550 }, thickness: 0.75, color: rgb(0, 0, 0) });

    page.drawText('Akun', { x: 115, y: 584, size: 10 });
    page.drawText('Rincian', { x: 250, y: 584, size: 10 });
    page.drawText('Jumlah', { x: 420, y: 584, size: 10 });
    page.drawText('521213', { x: 98, y: 559, size: 10 });
    page.drawText('Belanja Honor Output Kegiatan', { x: 178, y: 559, size: 10 });
    page.drawText('Honor petugas', { x: 178, y: 530, size: 10 });
    page.drawText('39.600.000', { x: 390, y: 530, size: 10 });

    const bytes = await doc.save();
    const loaded = await pdfjsLib.getDocument({ data: bytes, verbosity: 0 }).promise;
    const pdfPage = await loaded.getPage(1);
    const viewport = pdfPage.getViewport({ scale: 1 });
    const opList = await pdfPage.getOperatorList();
    const textContent = await pdfPage.getTextContent();

    // Verify constructPath contains Float32Array drawOps & extract lines
    const hLines: HorizontalLineSegment[] = [];
    const vLines: VerticalLineSegment[] = [];
    for (let i = 0; i < opList.fnArray.length; i++) {
      if (opList.fnArray[i] === pdfjsLib.OPS.constructPath) {
        const pathOp = opList.argsArray[i][0] as number;
        const drawOps = opList.argsArray[i][1]?.[0] as ArrayLike<number> | undefined;
        expect(drawOps).toBeDefined();
        expect(typeof drawOps!.length).toBe('number');

        const pts: { x: number; y: number }[] = [];
        for (let k = 0; k < drawOps!.length; ) {
          const cmd = drawOps![k++];
          if (cmd === 0 || cmd === 1) {
            pts.push({ x: drawOps![k++], y: viewport.height - drawOps![k++] });
          } else if (cmd === 4 && pts.length > 0) {
            pts.push({ ...pts[0] });
          }
        }
        if (pathOp === pdfjsLib.OPS.fill && pts.length >= 4) {
          const pxs = pts.map((p) => p.x);
          const pys = pts.map((p) => p.y);
          const minX = Math.min(...pxs);
          const maxX = Math.max(...pxs);
          const minY = Math.min(...pys);
          const maxY = Math.max(...pys);
          if (maxY - minY <= 6 && maxX - minX >= 12) {
            hLines.push({ x1: minX, x2: maxX, y: (minY + maxY) / 2, thickness: maxY - minY, color: '000000' });
          }
        } else if (pathOp === pdfjsLib.OPS.stroke) {
          for (let p = 0; p < pts.length - 1; p++) {
            const a = pts[p];
            const b = pts[p + 1];
            if (Math.abs(a.y - b.y) <= 1.2 && Math.abs(a.x - b.x) >= 6) {
              hLines.push({ x1: Math.min(a.x, b.x), x2: Math.max(a.x, b.x), y: (a.y + b.y) / 2, thickness: 1, color: '000000' });
            } else if (Math.abs(a.x - b.x) <= 1.2 && Math.abs(a.y - b.y) >= 6) {
              vLines.push({ x: (a.x + b.x) / 2, y1: Math.min(a.y, b.y), y2: Math.max(a.y, b.y), thickness: 1, color: '000000' });
            }
          }
        }
      }
    }

    const items: PositionedTextItem[] = textContent.items
      .filter((it): it is typeof it & { str: string; transform: number[]; width: number; height: number; fontName: string } => 'str' in it)
      .map((it) => {
        const fontSize = Math.hypot(it.transform[0], it.transform[1]) || 10;
        return {
          str: it.str,
          x: it.transform[4],
          y: viewport.height - it.transform[5],
          width: it.width,
          height: it.height || fontSize,
          fontSize,
          fontName: it.fontName,
          isBold: false,
          isItalic: false,
        };
      });

    const detected = detectTablesAndRules(hLines, vLines, items);
    await loaded.destroy();

    expect(detected.standaloneHorizontalLines).toHaveLength(1);
    expect(detected.tables).toHaveLength(1);
    expect(detected.tables[0].rows[1][1].colSpan).toBe(2);
    expect(detected.tables[0].rows[1][1].lines[0].text).toBe('Belanja Honor Output Kegiatan');
  });

  it('builds exact-frame DOCX with behindDocument graphic layer and page-anchored frames', async () => {
    const pngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const pngBytes = Uint8Array.from(Buffer.from(pngBase64, 'base64'));

    const doc = new Document({
      sections: [
        {
          properties: {
            page: {
              size: { width: 11906, height: 16838 },
              margin: { top: 0, right: 0, bottom: 0, left: 0 },
            },
          },
          children: [
            new Paragraph({
              spacing: { before: 0, after: 0, line: 20, lineRule: LineRuleType.EXACT },
              children: [
                new ImageRun({
                  data: pngBytes,
                  transformation: { width: 794, height: 1123 },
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
            }),
            new Paragraph({
              spacing: { before: 0, after: 0, line: 220, lineRule: LineRuleType.AT_LEAST },
              frame: {
                type: 'absolute',
                position: { x: 2160, y: 2400 },
                anchor: {
                  horizontal: FrameAnchorType.PAGE,
                  vertical: FrameAnchorType.PAGE,
                },
                space: { horizontal: 0, vertical: 0 },
                width: 6400,
                wrap: FrameWrap.NONE,
              },
              children: [
                new TextRun({
                  text: 'KERANGKA ACUAN KERJA (KAK)',
                  bold: true,
                  size: 22,
                  font: 'Arial',
                }),
              ],
            }),
          ],
        },
      ],
    });

    const blob = await Packer.toBlob(doc);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');

    expect(xml).toContain('behindDoc="1"');
    expect(xml).toContain('w:framePr');
    expect(xml).toContain('w:hAnchor="page"');
    expect(xml).toContain('w:vAnchor="page"');
    expect(xml).toContain('KERANGKA ACUAN KERJA (KAK)');
  });

  it('reconstructs flowing native Word elements (tabs, justified paragraphs, bordered tables, 2-col signatures) without framePr', async () => {
    const items: PositionedTextItem[] = [
      // Centered title (595pt page, width=137.5 -> x=(595-137.5)/2 = 228.75)
      makeItem('KERANGKA ACUAN KERJA (KAK)', 228, 120, 11, { isBold: true }),
      // Single-item label + tab
      { ...makeItem('A.  Latar Belakang', 85, 160, 10, { isBold: true }), width: 120 },
      // Multi-line justified paragraph + explicit space
      { ...makeItem('Sektor pariwisata merupakan salah satu sektor unggulan yang sangat penting bagi', 105, 180, 10), width: 425 },
      { ...makeItem('yaitu', 105, 194, 10), width: 22, hasSpaceAfter: true },
      { ...makeItem('data Tingkat Penghunian Kamar Hotel.', 127, 194, 10), width: 190 },
      // 5-col table items (y=240..320)
      makeItem('Akun', 100, 255, 10, { isBold: true }),
      makeItem('Rincian', 200, 255, 10, { isBold: true }),
      makeItem('Volume', 360, 255, 10, { isBold: true }),
      makeItem('Harga', 415, 255, 10, { isBold: true }),
      makeItem('Jumlah', 475, 255, 10, { isBold: true }),
      makeItem('521213', 100, 280, 10),
      makeItem('Belanja Honor Output Kegiatan', 175, 280, 10),
      makeItem('Honor petugas', 175, 305, 10),
      makeItem('600 Dok', 360, 305, 10),
      makeItem('66.000', 415, 305, 10),
      makeItem('39.600.000', 475, 305, 10),
      // 2-col signature block (y=400..480)
      makeItem('Mengetahui,', 150, 415, 10),
      makeItem('Krui, 5 Januari 2026', 395, 400, 10),
      makeItem('Pejabat Pembuat Komitmen', 120, 432, 10),
      makeItem('Penanggung Jawab Kegiatan', 375, 432, 10),
      makeItem('Purwanda, SIP', 150, 495, 10),
      makeItem('Eva Nirwana, SST', 395, 495, 10),
    ];

    const hLines: HorizontalLineSegment[] = [
      { x1: 90, x2: 530, y: 240, thickness: 0.75, color: '000000' },
      { x1: 90, x2: 530, y: 265, thickness: 0.75, color: '000000' },
      { x1: 90, x2: 530, y: 290, thickness: 0.75, color: '000000' },
      { x1: 90, x2: 530, y: 320, thickness: 0.75, color: '000000' },
    ];
    const vLines: VerticalLineSegment[] = [
      { x: 90, y1: 240, y2: 320, thickness: 0.75, color: '000000' },
      { x: 165, y1: 240, y2: 320, thickness: 0.75, color: '000000' },
      { x: 350, y1: 240, y2: 265, thickness: 0.75, color: '000000' },
      { x: 350, y1: 290, y2: 320, thickness: 0.75, color: '000000' },
      { x: 405, y1: 240, y2: 265, thickness: 0.75, color: '000000' },
      { x: 405, y1: 290, y2: 320, thickness: 0.75, color: '000000' },
      { x: 465, y1: 240, y2: 265, thickness: 0.75, color: '000000' },
      { x: 465, y1: 290, y2: 320, thickness: 0.75, color: '000000' },
      { x: 530, y1: 240, y2: 320, thickness: 0.75, color: '000000' },
    ];

    const elements = await reconstructWordPageElements({
      pageWidth: 595,
      pageHeight: 842,
      marginLeftPt: 60,
      marginRightPt: 60,
      marginTopPt: 40,
      items,
      graphics: {
        horizontalLines: hLines,
        verticalLines: vLines,
        graphicBoxes: [],
        coloredTextHints: [],
      },
      renderedCanvas: {} as HTMLCanvasElement,
    });

    const doc = new Document({
      sections: [
        {
          properties: { page: { size: { width: 11900, height: 16840 } } },
          children: elements,
        },
      ],
    });
    const blob = await Packer.toBlob(doc);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file('word/document.xml')!.async('string');

    expect(xml).not.toContain('w:framePr');
    expect(xml).toContain('w:tbl');
    expect(xml).toContain('w:gridSpan w:val="4"');
    expect(xml).toContain('w:trHeight');
    expect(xml).toContain('w:jc w:val="center"');
    expect(xml).toContain('w:jc w:val="both"');
    expect(xml).toContain('<w:tab/>');
    expect(xml).toContain('yaitu');
    expect(xml).toContain('Purwanda, SIP');
    expect(xml).toContain('Eva Nirwana, SST');
  });
});
