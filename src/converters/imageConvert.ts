import JSZip from 'jszip';
import type { ConversionResult, ProgressCallback, RenderedPageImage } from '../types/converter';
import { canvasToBlob, stripExtension } from '../utils/fileHelpers';

export interface ImageConvertOptions {
  targetFormat: 'image/jpeg' | 'image/png' | 'image/webp';
  quality: number; // 0.1 - 1.0
  maxWidth: number | null;
}

function loadImageElement(file: File): Promise<{ img: HTMLImageElement; objectUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, objectUrl });
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Gagal membaca file gambar "${file.name}".`));
    };
    img.src = objectUrl;
  });
}

function extFromMime(mime: ImageConvertOptions['targetFormat']): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

export async function convertAndCompressImages(
  files: File[],
  options: ImageConvertOptions,
  onProgress?: ProgressCallback
): Promise<ConversionResult> {
  if (files.length === 0) {
    throw new Error('Pilih minimal 1 file gambar terlebih dahulu.');
  }

  const ext = extFromMime(options.targetFormat);
  const outputs: RenderedPageImage[] = [];

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(
      Math.round(((i + 0.5) / files.length) * 85),
      `Memproses gambar ${i + 1} dari ${files.length}: ${file.name}...`
    );

    const { img, objectUrl } = await loadImageElement(file);
    try {
      let targetW = img.naturalWidth;
      let targetH = img.naturalHeight;

      if (options.maxWidth && targetW > options.maxWidth) {
        const ratio = options.maxWidth / targetW;
        targetW = options.maxWidth;
        targetH = Math.round(targetH * ratio);
      }

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, targetW);
      canvas.height = Math.max(1, targetH);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Browser tidak mendukung Canvas 2D.');
      }

      if (options.targetFormat === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }

      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await canvasToBlob(canvas, options.targetFormat, options.quality);
      const outName = `${stripExtension(file.name)}.${ext}`;
      const previewUrl = URL.createObjectURL(blob);

      outputs.push({
        page: i + 1,
        filename: outName,
        blob,
        url: previewUrl,
      });
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  if (outputs.length === 1) {
    onProgress?.(100, 'Selesai!');
    return {
      blob: outputs[0].blob,
      filename: outputs[0].filename,
      mimeType: options.targetFormat,
      summary: `Gambar berhasil dikonversi ke ${ext.toUpperCase()}.`,
      previewImages: outputs,
    };
  }

  onProgress?.(92, 'Mengemas gambar ke dalam arsip ZIP...');
  const zip = new JSZip();
  const usedNames = new Map<string, number>();

  for (const item of outputs) {
    const count = usedNames.get(item.filename) ?? 0;
    usedNames.set(item.filename, count + 1);
    const uniqueName =
      count === 0
        ? item.filename
        : `${stripExtension(item.filename)}-${count + 1}.${ext}`;
    zip.file(uniqueName, item.blob);
  }

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  onProgress?.(100, 'Selesai!');

  return {
    blob: zipBlob,
    filename: `gambar-konversi-${outputs.length}-file.zip`,
    mimeType: 'application/zip',
    summary: `${outputs.length} gambar berhasil dikonversi ke ${ext.toUpperCase()} dan dikemas dalam ZIP.`,
    previewImages: outputs,
  };
}
