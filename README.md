# Karsa Catur | Pelatih Stockfish 19 NNUE & Akademi AI

Aplikasi web latihan catur mandiri (tanpa multiplayer) untuk belajar catur terstruktur dari tingkat dasar hingga mahir.

**Live Demo**: https://puffilionrawr.github.io/chess-academy/

## Arsitektur & Fitur Utama

1. **Dual-Worker Stockfish WebAssembly (`public/stockfish/` + `src/services/stockfishEngine.ts`)**
   - Mendukung dua varian engine single-threaded yang bisa diganti langsung dari Pengaturan (tanpa server dan tanpa header COOP/COEP):
     - **Stockfish 19 Lite NNUE** (`1,87 MB`, default, evaluasi jaringan saraf modern)
     - **Stockfish 10 Cepat** (`558 KB`, fallback ringan untuk perangkat lama)
   - **Opponent Worker**: memainkan lawan dari Pemula (~850 Elo) hingga Grandmaster (~2800 Elo).
   - **Analyzer Worker**: selalu berjalan pada `Skill Level 20` (`MultiPV 3`) untuk evaluasi, klasifikasi langkah, dan panah rekomendasi.

2. **Hybrid AI Coach + Pelacak Token Lokal + Suara Coach (`src/services/geminiCoach.ts` + `src/utils/coachSpeech.ts`)**
   - Fakta papan diekstrak secara deterministik (`chess.js` + Stockfish) sebelum dikirim ke **Google Gemini API** (`@google/genai` Interactions API) agar bebas halusinasi taktis.
   - Pelacak lokal pemakaian API (request harian, total token input/output/thinking per model) tercatat otomatis dari `interaction.usage`.
   - **Suara Coach (Web Speech API)** opsional dengan penerjemah notasi catur (`Nf3` -> *"Kuda ke f3"*, `O-O` -> *"rokade pendek"*).

3. **Alat Latihan Interaktif, Grafik Scrubbing, & Tema UI Dinamis**
   - **Panah & Sorotan Klik-Kanan** di papan (tahan klik-kanan dan geser seperti Chess.com; tahan Shift/Ctrl/Alt untuk variasi warna).
   - **Drag Scrubbing Grafik Keunggulan**: tekan dan geser pada grafik evaluasi pasca-pertandingan untuk menelusuri seluruh posisi papan secara real-time tanpa membebani antrean engine.
   - **Tema Papan + Palet UI Dinamis**: Turnamen Hijau, Kayu Klasik, dan Modern Biru menyelaraskan warna papan sekaligus seluruh antarmuka.

4. **Akademi Interaktif (16 Modul / 32 Latihan) + Opening Explorer Lichess**
   - 16 modul terkurasi (Pembukaan, Taktik, Strategi Middlegame, Endgame termasuk Oposisi, Philidor, dan Lucena) dengan 139 langkah demonstrasi dan 32 latihan praktik terverifikasi.
   - **Opening Explorer** terhubung ke API publik Lichess (`masters` & klub `1600–2500`) dengan fallback buku lokal offline, evaluasi Stockfish langsung, dan tombol **"Latih Posisi Ini vs Stockfish"**.

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

## Verifikasi Kurikulum & Build

```bash
npm run verify:curriculum
npm run build
```
