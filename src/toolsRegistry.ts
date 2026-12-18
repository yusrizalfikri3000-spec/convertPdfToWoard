import type { ToolDefinition } from './types/converter';

export const TOOLS: ToolDefinition[] = [
  {
    id: 'pdf-to-word',
    title: 'PDF ke Word',
    shortTitle: 'PDF → Word',
    description: 'Ubah dokumen PDF menjadi file Word (.docx) yang mudah diedit lengkap dengan paragraf dan halaman scan.',
    category: 'from-pdf',
    accept: '.pdf,application/pdf',
    acceptLabel: 'File PDF (.pdf)',
    multiple: false,
    accent: '#2563EB',
    accentSoft: '#EFF6FF',
    fromLabel: 'PDF',
    toLabel: 'DOCX',
    popular: true,
  },
  {
    id: 'pdf-to-excel',
    title: 'PDF ke Excel',
    shortTitle: 'PDF → Excel',
    description: 'Ekstrak tabel & data kolom dari PDF menjadi spreadsheet Excel (.xlsx) siap olah.',
    category: 'from-pdf',
    accept: '.pdf,application/pdf',
    acceptLabel: 'File PDF (.pdf)',
    multiple: false,
    accent: '#059669',
    accentSoft: '#ECFDF5',
    fromLabel: 'PDF',
    toLabel: 'XLSX',
    popular: true,
  },
  {
    id: 'pdf-to-image',
    title: 'PDF ke JPG / PNG',
    shortTitle: 'PDF → JPG',
    description: 'Render setiap halaman PDF menjadi gambar JPG atau PNG berkualitas tinggi hingga 300 DPI.',
    category: 'from-pdf',
    accept: '.pdf,application/pdf',
    acceptLabel: 'File PDF (.pdf)',
    multiple: false,
    accent: '#D97706',
    accentSoft: '#FFFBEB',
    fromLabel: 'PDF',
    toLabel: 'JPG/PNG',
    popular: true,
  },
  {
    id: 'image-to-pdf',
    title: 'JPG / PNG ke PDF',
    shortTitle: 'Gambar → PDF',
    description: 'Gabungkan satu atau banyak gambar JPG, PNG, dan WebP menjadi satu file PDF rapi.',
    category: 'to-pdf',
    accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
    acceptLabel: 'Gambar JPG, PNG, WebP',
    multiple: true,
    accent: '#E11D48',
    accentSoft: '#FFF1F2',
    fromLabel: 'GAMBAR',
    toLabel: 'PDF',
    popular: true,
  },
  {
    id: 'word-to-pdf',
    title: 'Word ke PDF',
    shortTitle: 'Word → PDF',
    description: 'Konversi dokumen Microsoft Word (.docx, .doc) menjadi PDF siap kirim dan cetak.',
    category: 'to-pdf',
    accept: '.docx,.doc,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    acceptLabel: 'Dokumen Word (.docx, .doc)',
    multiple: false,
    accent: '#4F46E5',
    accentSoft: '#EEF2FF',
    fromLabel: 'DOCX',
    toLabel: 'PDF',
  },
  {
    id: 'excel-to-pdf',
    title: 'Excel / CSV ke PDF',
    shortTitle: 'Excel → PDF',
    description: 'Ubah spreadsheet Excel (.xlsx, .xls) atau CSV menjadi tabel PDF yang rapi.',
    category: 'to-pdf',
    accept: '.xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel',
    acceptLabel: 'Spreadsheet (.xlsx, .xls, .csv)',
    multiple: false,
    accent: '#0F766E',
    accentSoft: '#F0FDFA',
    fromLabel: 'XLSX',
    toLabel: 'PDF',
  },
  {
    id: 'merge-pdf',
    title: 'Gabung PDF',
    shortTitle: 'Gabung PDF',
    description: 'Satukan beberapa file PDF menjadi satu dokumen lengkap dengan urutan sesuai keinginan.',
    category: 'organize-pdf',
    accept: '.pdf,application/pdf',
    acceptLabel: 'Beberapa file PDF (.pdf)',
    multiple: true,
    accent: '#7C3AED',
    accentSoft: '#F5F3FF',
    fromLabel: 'PDF + PDF',
    toLabel: '1 PDF',
  },
  {
    id: 'split-pdf',
    title: 'Pisah / Ekstrak PDF',
    shortTitle: 'Pisah PDF',
    description: 'Ambil halaman tertentu (misal 1-3, 5) atau pecah setiap halaman PDF menjadi file terpisah.',
    category: 'organize-pdf',
    accept: '.pdf,application/pdf',
    acceptLabel: 'File PDF (.pdf)',
    multiple: false,
    accent: '#9333EA',
    accentSoft: '#FAF5FF',
    fromLabel: 'PDF',
    toLabel: 'HALAMAN',
  },
  {
    id: 'pdf-to-text',
    title: 'PDF ke Teks (.txt)',
    shortTitle: 'PDF → Teks',
    description: 'Ekstrak seluruh teks dari file PDF agar mudah disalin atau disimpan sebagai .txt.',
    category: 'image-text',
    accept: '.pdf,application/pdf',
    acceptLabel: 'File PDF (.pdf)',
    multiple: false,
    accent: '#0284C7',
    accentSoft: '#F0F9FF',
    fromLabel: 'PDF',
    toLabel: 'TXT',
  },
  {
    id: 'image-convert',
    title: 'Ubah & Kompres Gambar',
    shortTitle: 'Kompres Gambar',
    description: 'Ubah format antar JPG, PNG, WebP sekaligus perkecil ukuran gambar dengan cepat.',
    category: 'image-text',
    accept: 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp',
    acceptLabel: 'Gambar JPG, PNG, WebP',
    multiple: true,
    accent: '#0D9488',
    accentSoft: '#F0FDFA',
    fromLabel: 'GAMBAR',
    toLabel: 'JPG/PNG/WEBP',
  },
];

export function getToolById(id: string): ToolDefinition {
  return TOOLS.find((t) => t.id === id) ?? TOOLS[0];
}

export function suggestToolsForFile(file: File): ToolDefinition[] {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf') || file.type === 'application/pdf') {
    return TOOLS.filter((t) =>
      ['pdf-to-word', 'pdf-to-excel', 'pdf-to-image', 'split-pdf', 'merge-pdf', 'pdf-to-text'].includes(t.id)
    );
  }
  if (name.endsWith('.docx')) {
    return TOOLS.filter((t) => t.id === 'word-to-pdf');
  }
  if (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.csv')) {
    return TOOLS.filter((t) => t.id === 'excel-to-pdf');
  }
  if (file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/.test(name)) {
    return TOOLS.filter((t) => ['image-to-pdf', 'image-convert'].includes(t.id));
  }
  return TOOLS;
}
