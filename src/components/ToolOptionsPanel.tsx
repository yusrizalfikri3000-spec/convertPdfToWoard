import type { ToolId } from '../types/converter';

export interface ConverterOptionsState {
  // PDF -> Word
  wordMode: 'office-native' | 'layout' | 'exact-frame' | 'text' | 'image';
  pageRange: string;
  // PDF -> Excel
  excelSheetMode: 'per-page' | 'single-sheet';
  excelColSensitivity: 'normal' | 'tight' | 'wide';
  // PDF -> Image
  imageFormat: 'image/jpeg' | 'image/png';
  imageDpi: '150' | '200' | '300';
  jpgQuality: '0.8' | '0.92' | '1';
  // Image -> PDF
  pdfPageSize: 'a4' | 'letter' | 'fit';
  pdfOrientation: 'auto' | 'portrait' | 'landscape';
  pdfMargin: 'none' | 'small' | 'normal';
  // Word / Excel -> PDF
  officePageSize: 'a4' | 'letter';
  officeOrientation: 'portrait' | 'landscape';
  // Split PDF
  splitMode: 'range' | 'all-zip';
  splitRange: string;
  // Image Convert / Compress
  convertFormat: 'image/jpeg' | 'image/png' | 'image/webp';
  convertQuality: '0.6' | '0.8' | '0.92';
  convertMaxWidth: 'none' | '1920' | '1280' | '800';
}

export const DEFAULT_OPTIONS: ConverterOptionsState = {
  wordMode: 'office-native',
  pageRange: '',
  excelSheetMode: 'per-page',
  excelColSensitivity: 'normal',
  imageFormat: 'image/jpeg',
  imageDpi: '200',
  jpgQuality: '0.92',
  pdfPageSize: 'a4',
  pdfOrientation: 'auto',
  pdfMargin: 'small',
  officePageSize: 'a4',
  officeOrientation: 'landscape',
  splitMode: 'range',
  splitRange: '1',
  convertFormat: 'image/jpeg',
  convertQuality: '0.8',
  convertMaxWidth: 'none',
};

interface ToolOptionsPanelProps {
  toolId: ToolId;
  options: ConverterOptionsState;
  onChange: <K extends keyof ConverterOptionsState>(key: K, value: ConverterOptionsState[K]) => void;
  totalPdfPages: number | null;
}

export function ToolOptionsPanel({
  toolId,
  options,
  onChange,
  totalPdfPages,
}: ToolOptionsPanelProps) {
  return (
    <div className="options-panel">
      <h4>Pengaturan Konversi</h4>

      {toolId === 'pdf-to-word' && (
        <>
          <div className="field">
            <label htmlFor="wordMode">Mode Tata Letak Word</label>
            <select
              id="wordMode"
              value={options.wordMode}
              onChange={(e) =>
                onChange('wordMode', e.target.value as ConverterOptionsState['wordMode'])
              }
            >
              <option value="office-native">Office / Cloud Engine (Presisi 100% &amp; Mengalir — Rekomendasi)</option>
              <option value="layout">Mode Browser: Presisi &amp; Mengalir (Tabel &amp; Paragraf)</option>
              <option value="exact-frame">Mode Browser: Kunci Posisi 100% (Frame + Latar Grafis)</option>
              <option value="text">Mode Browser: Teks Sederhana (Paragraf Polos)</option>
              <option value="image">Halaman Utuh sebagai Gambar</option>
            </select>
            <span className="field-hint">
              <strong>Office / Cloud Engine</strong> otomatis memakai Microsoft Word Engine (saat lokal) atau Cloud Engine <code>pdf2docx</code> (saat online) agar kop surat, logo, tabel bergaris, dan paragraf presisi penuh (otomatis fallback ke browser jika tidak terhubung).
            </span>
          </div>
          <div className="field">
            <label htmlFor="wordRange">Rentang Halaman (Opsional)</label>
            <input
              id="wordRange"
              type="text"
              placeholder={totalPdfPages ? `Contoh: 1-${totalPdfPages} (kosong = semua)` : 'Contoh: 1-3, 5 (kosong = semua)'}
              value={options.pageRange}
              onChange={(e) => onChange('pageRange', e.target.value)}
            />
          </div>
        </>
      )}

      {toolId === 'pdf-to-excel' && (
        <>
          <div className="field">
            <label htmlFor="excelSheetMode">Struktur Sheet Excel</label>
            <select
              id="excelSheetMode"
              value={options.excelSheetMode}
              onChange={(e) =>
                onChange(
                  'excelSheetMode',
                  e.target.value as ConverterOptionsState['excelSheetMode']
                )
              }
            >
              <option value="per-page">Satu Sheet per Halaman PDF</option>
              <option value="single-sheet">Gabungkan Semua Halaman ke 1 Sheet</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="excelColSens">Deteksi Pemisahan Kolom</label>
            <select
              id="excelColSens"
              value={options.excelColSensitivity}
              onChange={(e) =>
                onChange(
                  'excelColSensitivity',
                  e.target.value as ConverterOptionsState['excelColSensitivity']
                )
              }
            >
              <option value="normal">Normal (Direkomendasikan)</option>
              <option value="tight">Rapat (Pisahkan jarak kecil jadi kolom)</option>
              <option value="wide">Lebar (Gabungkan teks yang berdekatan)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="excelRange">Rentang Halaman (Opsional)</label>
            <input
              id="excelRange"
              type="text"
              placeholder="Contoh: 1-4 (kosong = semua halaman)"
              value={options.pageRange}
              onChange={(e) => onChange('pageRange', e.target.value)}
            />
          </div>
        </>
      )}

      {toolId === 'pdf-to-image' && (
        <>
          <div className="field">
            <label htmlFor="imgFormat">Format Gambar</label>
            <select
              id="imgFormat"
              value={options.imageFormat}
              onChange={(e) =>
                onChange('imageFormat', e.target.value as ConverterOptionsState['imageFormat'])
              }
            >
              <option value="image/jpeg">JPG (Ukuran Ringan, Cocok untuk Foto/Share)</option>
              <option value="image/png">PNG (Tajam Tanpa Kompresi Teks)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="imgDpi">Resolusi (Ketajaman)</label>
            <select
              id="imgDpi"
              value={options.imageDpi}
              onChange={(e) =>
                onChange('imageDpi', e.target.value as ConverterOptionsState['imageDpi'])
              }
            >
              <option value="150">Standar (150 DPI) — Cepat</option>
              <option value="200">Tinggi (200 DPI) — Seimbang</option>
              <option value="300">Ultra HD (300 DPI) — Siap Cetak</option>
            </select>
          </div>
          {options.imageFormat === 'image/jpeg' && (
            <div className="field">
              <label htmlFor="jpgQ">Kualitas JPG</label>
              <select
                id="jpgQ"
                value={options.jpgQuality}
                onChange={(e) =>
                  onChange('jpgQuality', e.target.value as ConverterOptionsState['jpgQuality'])
                }
              >
                <option value="0.8">Bagus (80%) — File Kecil</option>
                <option value="0.92">Tinggi (92%) — Direkomendasikan</option>
                <option value="1">Maksimal (100%)</option>
              </select>
            </div>
          )}
          <div className="field">
            <label htmlFor="imgRange">Rentang Halaman (Opsional)</label>
            <input
              id="imgRange"
              type="text"
              placeholder="Contoh: 1-3, 5 (kosong = semua)"
              value={options.pageRange}
              onChange={(e) => onChange('pageRange', e.target.value)}
            />
          </div>
        </>
      )}

      {toolId === 'image-to-pdf' && (
        <>
          <div className="field">
            <label htmlFor="pdfSize">Ukuran Halaman PDF</label>
            <select
              id="pdfSize"
              value={options.pdfPageSize}
              onChange={(e) =>
                onChange('pdfPageSize', e.target.value as ConverterOptionsState['pdfPageSize'])
              }
            >
              <option value="a4">A4 (Standar Dokumen)</option>
              <option value="letter">Letter (US)</option>
              <option value="fit">Otomatis Sesuai Ukuran Gambar</option>
            </select>
          </div>
          {options.pdfPageSize !== 'fit' && (
            <div className="field">
              <label htmlFor="pdfOrient">Orientasi</label>
              <select
                id="pdfOrient"
                value={options.pdfOrientation}
                onChange={(e) =>
                  onChange(
                    'pdfOrientation',
                    e.target.value as ConverterOptionsState['pdfOrientation']
                  )
                }
              >
                <option value="auto">Otomatis (Mengikuti Rasio Gambar)</option>
                <option value="portrait">Potret (Berdiri)</option>
                <option value="landscape">Lanskap (Mendatar)</option>
              </select>
            </div>
          )}
          <div className="field">
            <label htmlFor="pdfMargin">Margin</label>
            <select
              id="pdfMargin"
              value={options.pdfMargin}
              onChange={(e) =>
                onChange('pdfMargin', e.target.value as ConverterOptionsState['pdfMargin'])
              }
            >
              <option value="none">Tanpa Margin</option>
              <option value="small">Margin Kecil (Rapi)</option>
              <option value="normal">Margin Lebar</option>
            </select>
          </div>
        </>
      )}

      {toolId === 'word-to-pdf' && (
        <div className="field">
          <label htmlFor="wordPdfSize">Ukuran Kertas</label>
          <select
            id="wordPdfSize"
            value={options.officePageSize}
            onChange={(e) =>
              onChange('officePageSize', e.target.value as ConverterOptionsState['officePageSize'])
            }
          >
            <option value="a4">A4</option>
            <option value="letter">Letter</option>
          </select>
          <span className="field-hint">
            Mendukung file Word modern format <strong>.docx</strong> lengkap dengan judul, daftar, dan tabel.
          </span>
        </div>
      )}

      {toolId === 'excel-to-pdf' && (
        <>
          <div className="field">
            <label htmlFor="excelPdfOrient">Orientasi Halaman</label>
            <select
              id="excelPdfOrient"
              value={options.officeOrientation}
              onChange={(e) =>
                onChange(
                  'officeOrientation',
                  e.target.value as ConverterOptionsState['officeOrientation']
                )
              }
            >
              <option value="landscape">Lanskap (Cocok untuk banyak kolom)</option>
              <option value="portrait">Potret (Berdiri)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="excelPdfSize">Ukuran Kertas</label>
            <select
              id="excelPdfSize"
              value={options.officePageSize}
              onChange={(e) =>
                onChange('officePageSize', e.target.value as ConverterOptionsState['officePageSize'])
              }
            >
              <option value="a4">A4</option>
              <option value="letter">Letter</option>
            </select>
          </div>
        </>
      )}

      {toolId === 'merge-pdf' && (
        <div className="field">
          <span className="field-hint">
            Tambahkan 2 atau lebih file PDF di sebelah kiri. Gunakan tombol panah atas/bawah pada daftar file untuk mengatur urutan penggabungan.
          </span>
        </div>
      )}

      {toolId === 'split-pdf' && (
        <>
          <div className="field">
            <label htmlFor="splitMode">Mode Pemisahan</label>
            <select
              id="splitMode"
              value={options.splitMode}
              onChange={(e) =>
                onChange('splitMode', e.target.value as ConverterOptionsState['splitMode'])
              }
            >
              <option value="range">Ekstrak Halaman Tertentu jadi 1 PDF</option>
              <option value="all-zip">Pecah Semua Halaman jadi File Terpisah (.ZIP)</option>
            </select>
          </div>
          {options.splitMode === 'range' && (
            <div className="field">
              <label htmlFor="splitRange">Nomor / Rentang Halaman</label>
              <input
                id="splitRange"
                type="text"
                placeholder={totalPdfPages ? `Contoh: 1-3, ${totalPdfPages}` : 'Contoh: 1-3, 5'}
                value={options.splitRange}
                onChange={(e) => onChange('splitRange', e.target.value)}
              />
              <span className="field-hint">
                Pisahkan dengan koma atau tanda hubung, misalnya <code>1-3, 5, 8</code>.
              </span>
            </div>
          )}
        </>
      )}

      {toolId === 'pdf-to-text' && (
        <div className="field">
          <label htmlFor="txtRange">Rentang Halaman (Opsional)</label>
          <input
            id="txtRange"
            type="text"
            placeholder="Contoh: 1-5 (kosong = semua halaman)"
            value={options.pageRange}
            onChange={(e) => onChange('pageRange', e.target.value)}
          />
          <span className="field-hint">
            Hasil teks akan tampil di pratinjau agar bisa langsung disalin atau diunduh sebagai file <strong>.txt</strong>.
          </span>
        </div>
      )}

      {toolId === 'image-convert' && (
        <>
          <div className="field">
            <label htmlFor="convImgFmt">Format Tujuan</label>
            <select
              id="convImgFmt"
              value={options.convertFormat}
              onChange={(e) =>
                onChange('convertFormat', e.target.value as ConverterOptionsState['convertFormat'])
              }
            >
              <option value="image/jpeg">JPG</option>
              <option value="image/png">PNG</option>
              <option value="image/webp">WebP (Ukuran Paling Hemat)</option>
            </select>
          </div>
          {options.convertFormat !== 'image/png' && (
            <div className="field">
              <label htmlFor="convQuality">Tingkat Kualitas / Kompresi</label>
              <select
                id="convQuality"
                value={options.convertQuality}
                onChange={(e) =>
                  onChange(
                    'convertQuality',
                    e.target.value as ConverterOptionsState['convertQuality']
                  )
                }
              >
                <option value="0.6">Kompresi Tinggi (60% — Ukuran Kecil)</option>
                <option value="0.8">Seimbang (80% — Direkomendasikan)</option>
                <option value="0.92">Kualitas Tinggi (92%)</option>
              </select>
            </div>
          )}
          <div className="field">
            <label htmlFor="convMaxW">Batas Lebar Maksimal</label>
            <select
              id="convMaxW"
              value={options.convertMaxWidth}
              onChange={(e) =>
                onChange(
                  'convertMaxWidth',
                  e.target.value as ConverterOptionsState['convertMaxWidth']
                )
              }
            >
              <option value="none">Pertahankan Dimensi Asli</option>
              <option value="1920">Maks 1920px (Full HD)</option>
              <option value="1280">Maks 1280px (Web / Presentasi)</option>
              <option value="800">Maks 800px (Ringan untuk Email/WA)</option>
            </select>
          </div>
        </>
      )}
    </div>
  );
}
