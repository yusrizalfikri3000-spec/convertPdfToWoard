import { PDFDocument, PageSizes } from 'pdf-lib';
import type { ConversionResult, ProgressCallback } from '../types/converter';
import { canvasToBlob, stripExtension } from '../utils/fileHelpers';

export interface ImageToPdfOptions {
  pageSize: 'fit' | 'a4' | 'letter';
  orientation: 'auto' | 'portrait' | 'landscape';
  margin: 'none' | 'small' | 'normal';
}

function loadImg(file: File): Promise<{ img: HTMLImageElement; url: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Tidak dapat memuat gambar "${file.name}".`));
    };
    img.src = url;
  });
}

async function fileToEmbeddableBytes(
  file: File
): Promise<{ bytes: Uint8Array; kind: 'png' | 'jpg'; width: number; height: number }> {
  const { img, url } = await loadImg(file);
  try {
    const width = img.naturalWidth;
    const height = img.naturalHeight;

    // WebP or other non-JPG/PNG formats are normalized to PNG/JPG via canvas
    if (file.type === 'image/png' || file.name.toLowerCase().endsWith('.png')) {
      const buf = await file.arrayBuffer();
      return { bytes: new Uint8Array(buf), kind: 'png', width, height };
    }
    if (
      file.type === 'image/jpeg' ||
      /\.(jpg|jpeg)$/i.test(file.name)
    ) {
      const buf = await file.arrayBuffer();
      return { bytes: new Uint8Array(buf), kind: 'jpg', width, height };
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Gagal membuat canvas untuk konversi gambar.');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0);
    const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.94);
    const buf = await jpgBlob.arrayBuffer();
    return { bytes: new Uint8Array(buf), kind: 'jpg', width, height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function convertImagesToPdf(
  files: File[],
  options: ImageToPdfOptions,
  onProgress?: ProgressCallback
): Promise<ConversionResult> {
  if (files.length === 0) {
    throw new Error('Pilih minimal 1 gambar untuk dijadikan PDF.');
  }

  const pdfDoc = await PDFDocument.create();
  const marginPt = options.margin === 'none' ? 0 : options.margin === 'small' ? 20 : 40;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(
      Math.round(((i + 0.5) / files.length) * 88),
      `Menambahkan gambar ${i + 1} dari ${files.length}: ${file.name}...`
    );

    const { bytes, kind, width, height } = await fileToEmbeddableBytes(file);
    const embedded =
      kind === 'png' ? await pdfDoc.embedPng(bytes) : await pdfDoc.embedJpg(bytes);

    let pageWidth: number;
    let pageHeight: number;

    if (options.pageSize === 'fit') {
      // Convert pixels to points (72/96 scale, clamped reasonably)
      const ptW = Math.max(100, width * 0.75);
      const ptH = Math.max(100, height * 0.75);
      pageWidth = ptW + marginPt * 2;
      pageHeight = ptH + marginPt * 2;
    } else {
      const [baseW, baseH] =
        options.pageSize === 'letter' ? PageSizes.Letter : PageSizes.A4;
      const isImageLandscape = width > height;
      const useLandscape =
        options.orientation === 'landscape' ||
        (options.orientation === 'auto' && isImageLandscape);
      pageWidth = useLandscape ? baseH : baseW;
      pageHeight = useLandscape ? baseW : baseH;
    }

    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    const availW = Math.max(10, pageWidth - marginPt * 2);
    const availH = Math.max(10, pageHeight - marginPt * 2);
    const scale = Math.min(availW / width, availH / height);
    const drawW = width * scale;
    const drawH = height * scale;
    const x = (pageWidth - drawW) / 2;
    const y = (pageHeight - drawH) / 2;

    page.drawImage(embedded, { x, y, width: drawW, height: drawH });
  }

  onProgress?.(94, 'Menyusun file PDF...');
  const pdfBytes = await pdfDoc.save();
  const blob = new Blob([pdfBytes.slice().buffer], { type: 'application/pdf' });
  const baseName = stripExtension(files[0].name);
  const filename =
    files.length === 1 ? `${baseName}.pdf` : `${baseName}-dan-${files.length - 1}-lainnya.pdf`;

  onProgress?.(100, 'Selesai!');
  return {
    blob,
    filename,
    mimeType: 'application/pdf',
    summary: `${files.length} gambar berhasil diubah menjadi dokumen PDF (${files.length} halaman).`,
  };
}
