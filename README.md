# SiKENDI — Sistem Kendali Dokumen Terintegrasi

Aplikasi web kendali dokumen untuk Mayapada Hospital Kuningan (MHKN) yang membantu mengelola dokumen terkendali secara terpusat, termasuk penandaan dokumen dengan QR code dan pembuatan dokumen/laporan dalam format umum seperti PDF, Word, dan Excel.

## Fitur utama

- Pengelolaan dokumen terkendali secara terpusat: input dokumen, antrean persetujuan (*approval queue*), dokumen revisi, berkas dokumen, dan analitik dokumen.
- Penyusun dokumen SPO dan kebijakan (*builder*), pencarian cerdas (*smart search*), dan pratinjau PDF terintegrasi.
- Dashboard pemantauan: penuaan persetujuan (*approval aging*), linimasa kedaluwarsa dokumen, dan kepatuhan unit.
- Bagian akreditasi (pokja), timesheet, pengelolaan proyek, manajemen akun, audit log, dan pusat notifikasi.
- QR code pada dokumen terkendali untuk memudahkan penelusuran dan verifikasi dokumen.
- Pembuatan dan pengolahan dokumen Word (docx) serta PDF, ekspor data ke Excel, dan pengarsipan berkas (zip).
- Sinkronisasi data melalui Google Apps Script.

## Teknologi

- React 19 + TypeScript, dibangun dengan Vite
- Tailwind CSS 4 untuk antarmuka, Lucide untuk ikon, Motion untuk animasi
- Express sebagai server pendamping
- Recharts untuk grafik
- jsPDF/pdf-lib untuk PDF, docx untuk dokumen Word, SheetJS (xlsx) untuk Excel, qrcode untuk QR code

## Menjalankan secara lokal

Prasyarat: [Bun](https://bun.sh) (repo ini memakai `bun.lock`).

```bash
bun install
bun run dev
```

Perintah lain yang tersedia di `package.json`:

```bash
bun run build    # build produksi dengan Vite
bun run start    # menjalankan server
bun run lint     # pemeriksaan TypeScript (tsc --noEmit)
```

Salin `.env.example` menjadi `.env` dan isi nilainya sesuai konfigurasi lokal Anda sebelum menjalankan aplikasi. Jangan pernah meng-commit file `.env` yang berisi kredensial.

## Catatan

- Gunakan data contoh/dummy untuk demo, screenshot, dan pengujian.
- Jangan commit dokumen internal, data operasional, atau kredensial apa pun ke repo ini.

## Status

Aplikasi internal dalam pengembangan aktif.
