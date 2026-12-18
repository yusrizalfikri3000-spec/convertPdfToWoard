import { PDFDocument } from 'pdf-lib';
import JSZip from 'jszip';
import type { ConversionResult, ProgressCallback } from '../types/converter';
import { parsePageRanges, stripExtension } from '../utils/fileHelpers';

export async function mergePdfFiles(
  files: File[],
  onProgress?: ProgressCallback
): Promise<ConversionResult> {
  if (files.length < 2) {
    throw new Error('Pilih minimal 2 file PDF untuk digabungkan.');
  }

  const mergedPdf = await PDFDocument.create();
  let totalPages = 0;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(
      Math.round(((i + 0.5) / files.length) * 85),
      `Membaca file ${i + 1} dari ${files.length}: ${file.name}...`
    );

    const bytes = await file.arrayBuffer();
    const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
    const indices = srcDoc.getPageIndices();
    const copiedPages = await mergedPdf.copyPages(srcDoc, indices);
    for (const page of copiedPages) {
      mergedPdf.addPage(page);
    }
    totalPages += indices.length;
  }

  onProgress?.(92, 'Menyusun file PDF gabungan...');
  const pdfBytes = await mergedPdf.save();
  const blob = new Blob([pdfBytes.slice().buffer], { type: 'application/pdf' });
  const baseName = stripExtension(files[0].name);
  const filename = `${baseName}-gabungan.pdf`;

  onProgress?.(100, 'Selesai!');
  return {
    blob,
    filename,
    mimeType: 'application/pdf',
    summary: `${files.length} file PDF berhasil digabungkan menjadi ${totalPages} halaman.`,
  };
}

export interface SplitPdfOptions {
  mode: 'range' | 'all-zip';
  rangeText: string;
}

export async function splitPdfFile(
  file: File,
  options: SplitPdfOptions,
  onProgress?: ProgressCallback
): Promise<ConversionResult> {
  onProgress?.(10, 'Memuat dokumen PDF...');
  const bytes = await file.arrayBuffer();
  const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const totalPages = srcDoc.getPageCount();
  const baseName = stripExtension(file.name);

  if (options.mode === 'range') {
    const selectedPages = parsePageRanges(options.rangeText, totalPages);
    const outDoc = await PDFDocument.create();
    const zeroIndices = selectedPages.map((p) => p - 1);

    onProgress?.(50, `Mengekstrak ${selectedPages.length} halaman terpilih...`);
    const copiedPages = await outDoc.copyPages(srcDoc, zeroIndices);
    for (const page of copiedPages) {
      outDoc.addPage(page);
    }

    onProgress?.(90, 'Menyimpan PDF hasil ekstrak...');
    const outBytes = await outDoc.save();
    const blob = new Blob([outBytes.slice().buffer], { type: 'application/pdf' });

    onProgress?.(100, 'Selesai!');
    return {
      blob,
      filename: `${baseName}-ekstrak.pdf`,
      mimeType: 'application/pdf',
      summary: `${selectedPages.length} halaman (dari total ${totalPages} halaman) berhasil diekstrak menjadi 1 PDF.`,
    };
  }

  // Split every page into separate PDF inside a ZIP archive
  const zip = new JSZip();
  for (let i = 0; i < totalPages; i++) {
    onProgress?.(
      Math.round(15 + ((i + 1) / totalPages) * 70),
      `Memecah halaman ${i + 1} dari ${totalPages}...`
    );
    const singleDoc = await PDFDocument.create();
    const [copied] = await singleDoc.copyPages(srcDoc, [i]);
    singleDoc.addPage(copied);
    const pageBytes = await singleDoc.save();
    const padded = String(i + 1).padStart(String(totalPages).length, '0');
    zip.file(`${baseName}-hal-${padded}.pdf`, pageBytes);
  }

  onProgress?.(90, 'Mengemas semua halaman menjadi ZIP...');
  const zipBlob = await zip.generateAsync({ type: 'blob' });

  onProgress?.(100, 'Selesai!');
  return {
    blob: zipBlob,
    filename: `${baseName}-pisah-${totalPages}-halaman.zip`,
    mimeType: 'application/zip',
    summary: `PDF dipecah menjadi ${totalPages} file PDF terpisah di dalam arsip ZIP.`,
  };
}
