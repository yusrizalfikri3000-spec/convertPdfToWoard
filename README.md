# MudahSaja Studio — Konverter PDF, Word, Excel & Gambar

Website konverter dokumen modern yang berjalan 100% lokal (privat, tanpa unggah ke server eksternal, tanpa watermark) dengan dukungan **Microsoft Office Engine** di Windows serta fallback otomatis di browser.

## Fitur Utama
- **PDF → Word (`.docx`)**: Mendukung **Microsoft Word Engine (PDF Reflow)** untuk hasil presisi & mengalir bebas edit, plus mode browser (`Presisi & Mengalir`, `Kunci Posisi 100%`, `Teks`, dan `Gambar`).
- **PDF → Excel (`.xlsx`)**: Ekstraksi tabel berbasis koordinat kolom lengkap dengan pratinjau tabel.
- **PDF → JPG / PNG**: Pilihan resolusi 150 / 200 / 300 DPI, unduh satuan atau `.zip`.
- **JPG / PNG / WebP → PDF**: Gabungkan beberapa gambar menjadi 1 PDF dengan pengurutan & pengaturan kertas.
- **Word (`.docx`/`.doc`) → PDF** & **Excel/CSV (`.xlsx`/`.xls`/`.csv`) → PDF**.
- **Gabung PDF**, **Pisah / Ekstrak PDF**, **PDF → Teks (`.txt`)**, serta **Ubah & Kompres Gambar**.
- **Mode Terang & Mode Gelap**, pencarian alat cepat, serta riwayat konversi sesi.

## Cara Menjalankan

```powershell
# 1. Instal dependensi
npm install

# 2. Build frontend
npm run build

# 3. Jalankan website + Microsoft Office Engine lokal (Windows)
npm start
```

Buka browser di `http://127.0.0.1:4173/`.

### Mode Pengembangan
```powershell
npm run dev
```

### Pengujian
```powershell
npm test
```
