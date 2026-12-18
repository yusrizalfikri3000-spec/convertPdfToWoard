import * as XLSX from 'xlsx';
import type { ConversionResult, ProgressCallback, TablePreviewSheet } from '../types/converter';
import { parsePageRanges, stripExtension } from '../utils/fileHelpers';
import { extractPositionedTextFromPage, loadPdfFromFile } from './pdfCore';
import { extractTableGridFromItems } from './pdfLayoutParser';

export interface PdfToExcelOptions {
  sheetMode: 'per-page' | 'single-sheet';
  colSensitivity: 'normal' | 'tight' | 'wide';
  pageRange: string;
}

function getColGapMultiplier(sensitivity: PdfToExcelOptions['colSensitivity']): number {
  if (sensitivity === 'tight') return 0.9;
  if (sensitivity === 'wide') return 2.1;
  return 1.35;
}

function computeColumnWidths(rows: string[][]): { wch: number }[] {
  const maxCols = rows.reduce((max, r) => Math.max(max, r.length), 0);
  const widths: { wch: number }[] = [];
  for (let c = 0; c < maxCols; c++) {
    let maxLen = 10;
    for (const r of rows) {
      const val = r[c] ?? '';
      maxLen = Math.max(maxLen, Math.min(48, val.length + 2));
    }
    widths.push({ wch: maxLen });
  }
  return widths;
}

export async function convertPdfToExcel(
  file: File,
  options: PdfToExcelOptions,
  onProgress?: ProgressCallback
): Promise<ConversionResult> {
  onProgress?.(8, 'Membaca dokumen PDF...');
  const pdf = await loadPdfFromFile(file);

  try {
    const pages = parsePageRanges(options.pageRange, pdf.numPages);
    const multiplier = getColGapMultiplier(options.colSensitivity);
    const workbook = XLSX.utils.book_new();
    const previewSheets: TablePreviewSheet[] = [];
    const combinedRows: string[][] = [];
    let totalExtractedRows = 0;

    for (let idx = 0; idx < pages.length; idx++) {
      const pageNum = pages[idx];
      onProgress?.(
        Math.round(12 + ((idx + 0.5) / pages.length) * 73),
        `Mengekstrak tabel halaman ${pageNum} (${idx + 1}/${pages.length})...`
      );

      const { items } = await extractPositionedTextFromPage(pdf, pageNum);
      const grid = extractTableGridFromItems(items, multiplier);
      const rows = grid.length > 0 ? grid : [['(Tidak ada teks/tabel terdeteksi pada halaman ini)']];
      totalExtractedRows += grid.length;

      if (options.sheetMode === 'per-page') {
        const sheetName = `Halaman ${pageNum}`;
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = computeColumnWidths(rows);
        XLSX.utils.book_append_sheet(workbook, ws, sheetName);
        previewSheets.push({ sheetName, rows });
      } else {
        if (idx > 0) {
          combinedRows.push([]);
        }
        combinedRows.push([`--- Halaman ${pageNum} ---`]);
        combinedRows.push(...rows);
      }
    }

    if (options.sheetMode === 'single-sheet') {
      const ws = XLSX.utils.aoa_to_sheet(combinedRows);
      ws['!cols'] = computeColumnWidths(combinedRows);
      XLSX.utils.book_append_sheet(workbook, ws, 'Semua Halaman');
      previewSheets.push({ sheetName: 'Semua Halaman', rows: combinedRows });
    }

    onProgress?.(92, 'Menyusun file Excel (.xlsx)...');
    const xlsxBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    const blob = new Blob([xlsxBuffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    onProgress?.(100, 'Selesai!');
    return {
      blob,
      filename: `${stripExtension(file.name)}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      summary: `${totalExtractedRows} baris data dari ${pages.length} halaman diekstrak ke Excel (.xlsx).`,
      previewTable: previewSheets,
    };
  } finally {
    await pdf.destroy();
  }
}
