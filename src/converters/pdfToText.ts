import type { ConversionResult, ProgressCallback } from '../types/converter';
import { parsePageRanges, stripExtension } from '../utils/fileHelpers';
import { extractPositionedTextFromPage, loadPdfFromFile } from './pdfCore';
import { groupItemsIntoLines } from './pdfLayoutParser';

export async function convertPdfToText(
  file: File,
  pageRange: string,
  onProgress?: ProgressCallback
): Promise<ConversionResult> {
  onProgress?.(8, 'Membaca dokumen PDF...');
  const pdf = await loadPdfFromFile(file);

  try {
    const pages = parsePageRanges(pageRange, pdf.numPages);
    const chunks: string[] = [];

    for (let idx = 0; idx < pages.length; idx++) {
      const pageNum = pages[idx];
      onProgress?.(
        Math.round(15 + ((idx + 0.5) / pages.length) * 75),
        `Mengekstrak teks halaman ${pageNum} (${idx + 1}/${pages.length})...`
      );
      const { items } = await extractPositionedTextFromPage(pdf, pageNum);
      const lines = groupItemsIntoLines(items);
      const pageText = lines.map((l) => l.text).join('\n');
      chunks.push(`=== Halaman ${pageNum} ===\n${pageText || '(Tidak ada teks)'}`);
    }

    const fullText = chunks.join('\n\n');
    const blob = new Blob([fullText], { type: 'text/plain;charset=utf-8' });

    onProgress?.(100, 'Selesai!');
    return {
      blob,
      filename: `${stripExtension(file.name)}.txt`,
      mimeType: 'text/plain',
      summary: `Teks dari ${pages.length} halaman berhasil diekstrak.`,
      previewText: fullText,
    };
  } finally {
    await pdf.destroy();
  }
}
