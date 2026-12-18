import JSZip from 'jszip';
import type { ConversionResult, ProgressCallback, RenderedPageImage } from '../types/converter';
import { canvasToBlob, parsePageRanges, stripExtension } from '../utils/fileHelpers';
import { loadPdfFromFile, renderPdfPageToCanvas } from './pdfCore';

export interface PdfToImageOptions {
  format: 'image/jpeg' | 'image/png';
  dpi: number;
  quality: number;
  pageRange: string;
}

export async function convertPdfToImages(
  file: File,
  options: PdfToImageOptions,
  onProgress?: ProgressCallback
): Promise<ConversionResult> {
  onProgress?.(5, 'Membuka file PDF...');
  const pdf = await loadPdfFromFile(file);

  try {
    const pages = parsePageRanges(options.pageRange, pdf.numPages);
    const scale = options.dpi / 72;
    const ext = options.format === 'image/png' ? 'png' : 'jpg';
    const baseName = stripExtension(file.name);
    const renderedImages: RenderedPageImage[] = [];

    for (let idx = 0; idx < pages.length; idx++) {
      const pageNum = pages[idx];
      onProgress?.(
        Math.round(10 + ((idx + 0.5) / pages.length) * 75),
        `Merender halaman ${pageNum} ke ${ext.toUpperCase()}...`
      );

      const canvas = await renderPdfPageToCanvas(pdf, pageNum, scale);
      const blob = await canvasToBlob(canvas, options.format, options.quality);
      const padded = String(pageNum).padStart(String(pdf.numPages).length, '0');
      const filename =
        pages.length === 1 ? `${baseName}.${ext}` : `${baseName}-hal-${padded}.${ext}`;
      const url = URL.createObjectURL(blob);

      renderedImages.push({
        page: pageNum,
        filename,
        blob,
        url,
      });
    }

    if (renderedImages.length === 1) {
      onProgress?.(100, 'Selesai!');
      return {
        blob: renderedImages[0].blob,
        filename: renderedImages[0].filename,
        mimeType: options.format,
        summary: `1 halaman PDF berhasil diubah menjadi ${ext.toUpperCase()} (${options.dpi} DPI).`,
        previewImages: renderedImages,
      };
    }

    onProgress?.(90, 'Mengemas semua gambar ke file ZIP...');
    const zip = new JSZip();
    for (const item of renderedImages) {
      zip.file(item.filename, item.blob);
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });

    onProgress?.(100, 'Selesai!');
    return {
      blob: zipBlob,
      filename: `${baseName}-${ext}-${renderedImages.length}-halaman.zip`,
      mimeType: 'application/zip',
      summary: `${renderedImages.length} halaman PDF berhasil diubah ke ${ext.toUpperCase()} (${options.dpi} DPI).`,
      previewImages: renderedImages,
    };
  } finally {
    await pdf.destroy();
  }
}
