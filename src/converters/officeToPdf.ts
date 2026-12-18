import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import type { ConversionResult, ProgressCallback } from '../types/converter';
import { parseCsvToRows, stripExtension } from '../utils/fileHelpers';
import { checkOfficeBackend, convertViaOfficeBackend } from './officeApi';

export interface OfficeToPdfOptions {
  pageSize: 'a4' | 'letter';
  orientation: 'portrait' | 'landscape';
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function renderHtmlContainerToPdf(
  htmlContent: string,
  options: OfficeToPdfOptions,
  onProgress?: ProgressCallback
): Promise<Blob> {
  const isLandscape = options.orientation === 'landscape';
  const containerWidthPx = isLandscape ? 1120 : 794;

  const wrapper = document.createElement('div');
  wrapper.style.position = 'fixed';
  wrapper.style.left = '-99999px';
  wrapper.style.top = '0';
  wrapper.style.width = `${containerWidthPx}px`;
  wrapper.style.background = '#ffffff';
  wrapper.style.color = '#0f172a';
  wrapper.style.padding = '38px 42px';
  wrapper.style.fontFamily = "'Inter', Arial, sans-serif";
  wrapper.style.fontSize = '13px';
  wrapper.style.lineHeight = '1.6';
  wrapper.innerHTML = `
    <style>
      .ms-doc-root h1 { font-size: 22px; margin: 0 0 12px; color: #0f172a; }
      .ms-doc-root h2 { font-size: 18px; margin: 16px 0 8px; color: #1e293b; }
      .ms-doc-root h3 { font-size: 15px; margin: 14px 0 6px; color: #334155; }
      .ms-doc-root p { margin: 0 0 10px; }
      .ms-doc-root ul, .ms-doc-root ol { margin: 0 0 10px 20px; padding: 0; }
      .ms-doc-root img { max-width: 100%; height: auto; margin: 8px 0; }
      .ms-doc-root table { width: 100%; border-collapse: collapse; margin: 10px 0 18px; font-size: 11.5px; }
      .ms-doc-root th, .ms-doc-root td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; vertical-align: top; word-break: break-word; }
      .ms-doc-root tr:first-child td, .ms-doc-root th { background: #f1f5f9; font-weight: 700; }
      .ms-sheet-title { font-size: 14px; font-weight: 700; margin: 14px 0 6px; color: #0f172a; border-left: 3px solid #2563eb; padding-left: 8px; }
    </style>
    <div class="ms-doc-root">${htmlContent}</div>
  `;

  document.body.appendChild(wrapper);

  try {
    onProgress?.(55, 'Merender tata letak dokumen ke halaman PDF...');
    const canvas = await html2canvas(wrapper, {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
    });

    onProgress?.(82, 'Memotong dan menyusun halaman PDF...');
    const pdf = new jsPDF({
      orientation: options.orientation,
      unit: 'pt',
      format: options.pageSize,
    });

    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 20;
    const contentW = pageW - margin * 2;
    const contentH = pageH - margin * 2;

    const pxPerPt = canvas.width / contentW;
    const sliceHeightPx = Math.floor(contentH * pxPerPt);

    let yOffsetPx = 0;
    let pageIndex = 0;

    while (yOffsetPx < canvas.height) {
      const currentSliceH = Math.min(sliceHeightPx, canvas.height - yOffsetPx);
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = currentSliceH;
      const pCtx = pageCanvas.getContext('2d');
      if (!pCtx) break;

      pCtx.fillStyle = '#ffffff';
      pCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      pCtx.drawImage(
        canvas,
        0,
        yOffsetPx,
        canvas.width,
        currentSliceH,
        0,
        0,
        canvas.width,
        currentSliceH
      );

      const imgData = pageCanvas.toDataURL('image/jpeg', 0.94);
      const drawH = currentSliceH / pxPerPt;

      if (pageIndex > 0) {
        pdf.addPage();
      }
      pdf.addImage(imgData, 'JPEG', margin, margin, contentW, drawH);

      yOffsetPx += currentSliceH;
      pageIndex++;
    }

    return pdf.output('blob');
  } finally {
    document.body.removeChild(wrapper);
  }
}

export async function convertWordToPdf(
  file: File,
  options: Pick<OfficeToPdfOptions, 'pageSize'>,
  onProgress?: ProgressCallback
): Promise<ConversionResult> {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.docx') && !lower.endsWith('.doc')) {
    throw new Error('Pilih file Microsoft Word berformat .docx atau .doc.');
  }

  onProgress?.(12, 'Memeriksa Office / Cloud Engine...');
  if (await checkOfficeBackend()) {
    onProgress?.(45, 'Mengonversi Word ke PDF melalui Office / Cloud Engine...');
    const { blob, engine } = await convertViaOfficeBackend('word-to-pdf', file, file.name);
    onProgress?.(100, 'Selesai!');
    const engineLabel =
      engine === 'microsoft-office-com'
        ? 'Microsoft Word Engine'
        : 'Cloud Engine (LibreOffice)';
    return {
      blob,
      filename: `${stripExtension(file.name)}.pdf`,
      mimeType: 'application/pdf',
      summary: `Dokumen Word "${file.name}" berhasil dikonversi ke PDF via ${engineLabel}.`,
    };
  }

  if (!lower.endsWith('.docx')) {
    throw new Error('Format .doc lama memerlukan Microsoft Word Engine lokal (npm start).');
  }

  onProgress?.(18, 'Membaca isi dokumen Word (.docx)...');
  const buffer = await file.arrayBuffer();
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer });

  const safeHtml =
    result.value.trim().length > 0
      ? result.value
      : '<p>(Dokumen Word kosong atau tidak memiliki konten teks.)</p>';

  const pdfBlob = await renderHtmlContainerToPdf(
    safeHtml,
    { pageSize: options.pageSize, orientation: 'portrait' },
    onProgress
  );

  onProgress?.(100, 'Selesai!');
  return {
    blob: pdfBlob,
    filename: `${stripExtension(file.name)}.pdf`,
    mimeType: 'application/pdf',
    summary: `Dokumen Word "${file.name}" berhasil dikonversi ke PDF.`,
  };
}

export async function convertExcelToPdf(
  file: File,
  options: OfficeToPdfOptions,
  onProgress?: ProgressCallback
): Promise<ConversionResult> {
  onProgress?.(12, 'Memeriksa Office / Cloud Engine...');
  if (await checkOfficeBackend()) {
    onProgress?.(45, 'Mengonversi Excel ke PDF melalui Office / Cloud Engine...');
    const { blob, engine } = await convertViaOfficeBackend('excel-to-pdf', file, file.name);
    onProgress?.(100, 'Selesai!');
    const engineLabel =
      engine === 'microsoft-office-com'
        ? 'Microsoft Excel Engine'
        : 'Cloud Engine (LibreOffice)';
    return {
      blob,
      filename: `${stripExtension(file.name)}.pdf`,
      mimeType: 'application/pdf',
      summary: `Spreadsheet "${file.name}" berhasil dikonversi ke PDF via ${engineLabel}.`,
    };
  }

  onProgress?.(18, 'Membaca data spreadsheet...');
  const lower = file.name.toLowerCase();
  const sheetHtmlParts: string[] = [];

  if (lower.endsWith('.csv')) {
    const csvText = await file.text();
    const rows = parseCsvToRows(csvText);
    const tableRows = rows
      .map(
        (r) =>
          `<tr>${r.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`
      )
      .join('');
    sheetHtmlParts.push(
      `<div class="ms-sheet-title">${escapeHtml(file.name)}</div><table><tbody>${tableRows}</tbody></table>`
    );
  } else {
    const buf = await file.arrayBuffer();
    const workbook = XLSX.read(buf, { type: 'array' });

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<string[]>(sheet, {
        header: 1,
        defval: '',
        raw: false,
      });

      const nonEmptyRows = rows.filter((r) => r.some((cell) => String(cell).trim() !== ''));
      if (nonEmptyRows.length === 0) continue;

      const maxCols = nonEmptyRows.reduce((m, r) => Math.max(m, r.length), 1);
      const tableRows = nonEmptyRows
        .map((r) => {
          const cells = Array.from({ length: maxCols }, (_, idx) =>
            escapeHtml(String(r[idx] ?? ''))
          );
          return `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;
        })
        .join('');

      sheetHtmlParts.push(
        `<div class="ms-sheet-title">Sheet: ${escapeHtml(sheetName)}</div><table><tbody>${tableRows}</tbody></table>`
      );
    }
  }

  if (sheetHtmlParts.length === 0) {
    sheetHtmlParts.push('<p>(Spreadsheet tidak memiliki data yang bisa dicetak.)</p>');
  }

  const pdfBlob = await renderHtmlContainerToPdf(
    sheetHtmlParts.join(''),
    options,
    onProgress
  );

  onProgress?.(100, 'Selesai!');
  return {
    blob: pdfBlob,
    filename: `${stripExtension(file.name)}.pdf`,
    mimeType: 'application/pdf',
    summary: `Spreadsheet "${file.name}" (${sheetHtmlParts.length} sheet) berhasil dikonversi ke PDF.`,
  };
}
