import type { ConverterOptionsState } from '../components/ToolOptionsPanel';
import type { ConversionResult, ProgressCallback, ToolId } from '../types/converter';
import { convertAndCompressImages } from './imageConvert';
import { convertImagesToPdf } from './imageToPdf';
import { convertExcelToPdf, convertWordToPdf } from './officeToPdf';
import { mergePdfFiles, splitPdfFile } from './pdfOrganize';
import { convertPdfToExcel } from './pdfToExcel';
import { convertPdfToImages } from './pdfToImage';
import { convertPdfToText } from './pdfToText';
import { convertPdfToWord } from './pdfToWord';

export async function runConversion(
  toolId: ToolId,
  files: File[],
  options: ConverterOptionsState,
  onProgress?: ProgressCallback
): Promise<ConversionResult> {
  if (files.length === 0) {
    throw new Error('Silakan pilih atau seret minimal 1 file terlebih dahulu.');
  }

  switch (toolId) {
    case 'pdf-to-word':
      return convertPdfToWord(
        files[0],
        { mode: options.wordMode, pageRange: options.pageRange },
        onProgress
      );

    case 'pdf-to-excel':
      return convertPdfToExcel(
        files[0],
        {
          sheetMode: options.excelSheetMode,
          colSensitivity: options.excelColSensitivity,
          pageRange: options.pageRange,
        },
        onProgress
      );

    case 'pdf-to-image':
      return convertPdfToImages(
        files[0],
        {
          format: options.imageFormat,
          dpi: Number(options.imageDpi),
          quality: Number(options.jpgQuality),
          pageRange: options.pageRange,
        },
        onProgress
      );

    case 'image-to-pdf':
      return convertImagesToPdf(
        files,
        {
          pageSize: options.pdfPageSize,
          orientation: options.pdfOrientation,
          margin: options.pdfMargin,
        },
        onProgress
      );

    case 'word-to-pdf':
      return convertWordToPdf(
        files[0],
        { pageSize: options.officePageSize },
        onProgress
      );

    case 'excel-to-pdf':
      return convertExcelToPdf(
        files[0],
        {
          pageSize: options.officePageSize,
          orientation: options.officeOrientation,
        },
        onProgress
      );

    case 'merge-pdf':
      return mergePdfFiles(files, onProgress);

    case 'split-pdf':
      return splitPdfFile(
        files[0],
        { mode: options.splitMode, rangeText: options.splitRange },
        onProgress
      );

    case 'pdf-to-text':
      return convertPdfToText(files[0], options.pageRange, onProgress);

    case 'image-convert':
      return convertAndCompressImages(
        files,
        {
          targetFormat: options.convertFormat,
          quality: Number(options.convertQuality),
          maxWidth:
            options.convertMaxWidth === 'none' ? null : Number(options.convertMaxWidth),
        },
        onProgress
      );
  }
}
