import type { GraphicBox } from '../types/converter';

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, i);
  return `${value.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function stripExtension(filename: string): string {
  const lastDot = filename.lastIndexOf('.');
  if (lastDot <= 0) return filename;
  return filename.slice(0, lastDot);
}

export function getExtension(filename: string): string {
  const lastDot = filename.lastIndexOf('.');
  if (lastDot < 0) return '';
  return filename.slice(lastDot + 1).toLowerCase();
}

export function parsePageRanges(rangeInput: string, totalPages: number): number[] {
  const cleaned = rangeInput.trim();
  if (!cleaned) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const pages = new Set<number>();
  const parts = cleaned.split(',').map((p) => p.trim()).filter(Boolean);

  if (parts.length === 0) {
    throw new Error('Rentang halaman tidak boleh kosong.');
  }

  for (const part of parts) {
    if (part.includes('-')) {
      const bounds = part.split('-').map((b) => b.trim());
      if (bounds.length !== 2 || !/^\d+$/.test(bounds[0]) || !/^\d+$/.test(bounds[1])) {
        throw new Error(`Format rentang tidak valid: "${part}". Gunakan contoh seperti 1-3, 5.`);
      }
      const start = Number(bounds[0]);
      const end = Number(bounds[1]);
      if (start < 1 || end < 1 || start > totalPages || end > totalPages) {
        throw new Error(`Halaman "${part}" di luar batas (total ${totalPages} halaman).`);
      }
      if (start > end) {
        throw new Error(`Rentang terbalik "${part}": halaman awal harus lebih kecil atau sama dengan akhir.`);
      }
      for (let p = start; p <= end; p++) {
        pages.add(p);
      }
    } else {
      if (!/^\d+$/.test(part)) {
        throw new Error(`Nomor halaman tidak valid: "${part}".`);
      }
      const page = Number(part);
      if (page < 1 || page > totalPages) {
        throw new Error(`Halaman ${page} di luar batas (total ${totalPages} halaman).`);
      }
      pages.add(page);
    }
  }

  return Array.from(pages).sort((a, b) => a - b);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality = 0.92
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Gagal mengonversi gambar dari canvas.'));
        }
      },
      mimeType,
      quality
    );
  });
}

export function parseCsvToRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }

  return rows.filter((row) => row.some((cell) => cell !== ''));
}

export function cropCanvasBox(
  sourceCanvas: HTMLCanvasElement,
  box: GraphicBox,
  pageWidth: number,
  pageHeight: number,
  paddingPt = 2
): { canvas: HTMLCanvasElement; widthPt: number; heightPt: number } {
  const scaleX = sourceCanvas.width / pageWidth;
  const scaleY = sourceCanvas.height / pageHeight;

  const xPt = Math.max(0, box.x - paddingPt);
  const yPt = Math.max(0, box.y - paddingPt);
  const wPt = Math.min(pageWidth - xPt, box.width + paddingPt * 2);
  const hPt = Math.min(pageHeight - yPt, box.height + paddingPt * 2);

  const sx = Math.max(0, Math.floor(xPt * scaleX));
  const sy = Math.max(0, Math.floor(yPt * scaleY));
  const sw = Math.max(1, Math.min(sourceCanvas.width - sx, Math.ceil(wPt * scaleX)));
  const sh = Math.max(1, Math.min(sourceCanvas.height - sy, Math.ceil(hPt * scaleY)));

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, sw, sh);
    ctx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  }

  return { canvas: out, widthPt: wPt, heightPt: hPt };
}
