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

## Deploy Cloud Engine Gratis (`pdf2docx` + `LibreOffice`) untuk GitHub Pages

Folder `cloud-backend/` berisi server FastAPI + `pdf2docx` + `LibreOffice` berbasis Docker agar website di GitHub Pages juga menghasilkan konversi `PDF → Word` dan `Word/Excel → PDF` berpresisi tinggi secara gratis.

### Opsi 1: Render.com (Gratis, Langsung dari GitHub)
1. Daftar/login di [Render.com](https://render.com) menggunakan akun GitHub.
2. Klik **New → Blueprint**, pilih repo `convertPdfToWoard` (Render otomatis membaca `render.yaml`).
3. Klik **Apply** dan tunggu build Docker selesai (~3–5 menit) hingga mendapat URL, misalnya:
   `https://mudahsaja-cloud-engine.onrender.com`
4. Masuk ke repo GitHub Anda → **Settings → Secrets and variables → Actions → Variables → New repository variable**:
   - Name: `VITE_API_BASE_URL`
   - Value: `https://mudahsaja-cloud-engine.onrender.com` (tanpa garis miring di akhir)
5. Jalankan ulang workflow **Deploy MudahSaja Studio to GitHub Pages** di tab **Actions** (atau lakukan push kecil).

### Opsi 2: Hugging Face Spaces (Gratis, 16 GB RAM)
1. Buka [huggingface.co/new-space](https://huggingface.co/new-space), pilih **Space SDK: Docker (Blank)** dan hardware **CPU basic (Free)**.
2. Upload 3 file dari folder `cloud-backend/`: `Dockerfile`, `requirements.txt`, dan `app.py`.
3. Setelah status Space **Running**, salin URL Space Anda (contoh: `https://username-mudahsaja-engine.hf.space`) lalu pasang ke GitHub Repository Variable `VITE_API_BASE_URL` seperti langkah 4 di atas.

