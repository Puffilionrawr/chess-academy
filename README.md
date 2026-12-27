# Karsa Catur | Pelatih Stockfish WASM & Akademi AI

Aplikasi web latihan catur mandiri (tanpa multiplayer) yang dirancang untuk belajar catur terstruktur dari tingkat dasar hingga mahir.

## Arsitektur Utama

1. **Dual-Worker Stockfish WebAssembly (`public/stockfish/` + `src/services/stockfishEngine.ts`)**
   - Berjalan 100% lokal di browser tanpa server eksternal dan tanpa header `SharedArrayBuffer`/COOP-COEP.
   - **Opponent Worker**: menjalankan Stockfish dengan preset level dari Pemula (~850 Elo) hingga Grandmaster (~2800 Elo).
   - **Analyzer Worker**: selalu berjalan pada kekuatan penuh (`Skill Level 20`, MultiPV 3) untuk menghitung evaluasi centipawn/mate, variasi terbaik, dan klasifikasi langkah (*Book, Brilian, Terbaik, Sangat Bagus, Bagus, Kurang Akurat, Kesalahan, Blunder*).

2. **Hybrid AI Coach (`src/services/tacticalAnalyzer.ts` + `src/services/geminiCoach.ts`)**
   - Setiap langkah diverifikasi secara deterministik memakai `chess.js` dan Stockfish terlebih dahulu (mendeteksi buah menggantung, ancaman skakmat, pembukaan ECO, fase permainan, dan perubahan kendali pusat).
   - Data fakta terverifikasi tersebut kemudian dikirim ke **Google Gemini API** (`@google/genai` Interactions API, default `gemini-helium`) agar penjelasan bahasa alaminya bebas halusinasi taktis.
   - Tetap berfungsi penuh dalam mode offline jika API key belum diisi.

3. **Mode Latihan vs Mode Ujian + Review Pasca-Pertandingan**
   - **Mode Latihan**: evaluasi, panah rekomendasi, dan analisis pelatih tampil langsung di setiap langkah, dilengkapi tombol Mundur (Undo) dan Petunjuk.
   - **Mode Ujian**: seluruh indikator disembunyikan saat bermain agar melatih kalkulasi mandiri, lalu terbuka penuh bersama Grafik Keunggulan (*Advantage Chart*) dan akurasi saat Review.

4. **Akademi Interaktif (`src/data/curriculum.ts` + `src/components/AcademyView.tsx`)**
   - 12 modul terstruktur (Pembukaan, Taktik, Strategi Middlegame, Endgame termasuk Oposisi, Posisi Philidor, dan Posisi Lucena).
   - 85 langkah demonstrasi papan + 24 latihan praktik interaktif yang diverifikasi legalitasnya.

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Buka `http://localhost:5173` di browser desktop atau perangkat lain di jaringan lokal.

## Verifikasi Kurikulum & Build

```bash
npm run verify:curriculum
npm run build
```
