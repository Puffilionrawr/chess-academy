# Karsa Catur | Pelatih Stockfish 19 NNUE & Akademi AI

Aplikasi web latihan catur mandiri (tanpa multiplayer) untuk belajar catur terstruktur dari tingkat dasar hingga mahir.

**Live Demo**: https://puffilionrawr.github.io/chess-academy/

## Arsitektur & Fitur Utama

1. **Dual-Worker Stockfish WebAssembly (`public/stockfish/` + `src/services/stockfishEngine.ts`)**
   - Tiga varian engine single-threaded yang bisa diganti langsung dari Pengaturan:
     - **Stockfish 19 Full NNUE** (`~3600+ Elo`, Big Net 99 MB diunduh sekali via unpkg CDN + cache browser, fallback otomatis ke Lite bila offline)
     - **Stockfish 19 Lite NNUE** (`1,87 MB` lokal offline, default harian)
     - **Stockfish 10 Cepat** (`558 KB` lokal offline untuk perangkat lama)
   - **Opponent Worker**: level lawan dari Pemula (~850 Elo) hingga Grandmaster (~2800 Elo).
   - **Analyzer Worker**: kekuatan penuh (`Skill Level 20`, `MultiPV 3`) untuk evaluasi dan rekomendasi.

2. **Premove & Aturan Resmi FIDE (`src/components/ChessBoard.tsx` + `src/utils/fideRules.ts`)**
   - **Premove**: jadwalkan langkah saat lawan sedang berpikir (klik atau drag, klik-kanan/Esc untuk membatalkan), otomatis dieksekusi jika legal setelah balasan lawan.
   - **Poin Materi & Bidak Lawan Tertangkap (`src/utils/material.ts`, `src/components/MaterialStrip.tsx`)**: tampil seragam di seluruh layar berpapan (Bermain, Review, Kustom, Explorer, Akademi) dengan nilai klasik Pion +1, Kuda/Gajah +3, Benteng +5, Menteri +9, ikon bidak lawan yang didapat, total poin didapat, serta indikator keunggulan materi bersih (`Unggul +N`).
   - **Aturan Remis FIDE Lengkap**: Pat (Pasal 5.2.1), Posisi Mati / materi tidak cukup termasuk Gajah sewarna (Pasal 5.2.2), klaim remis Pengulangan 3 Kali (Pasal 9.2) & Aturan 50 Langkah (Pasal 9.3), serta remis otomatis Pengulangan 5 Kali (Pasal 9.6.1) & Aturan 75 Langkah (Pasal 9.6.2) dengan skakmat tetap menjadi prioritas utama.

3. **Hybrid AI Coach + Pelacak Token Lokal (`src/services/geminiCoach.ts`)**
   - Fakta papan diekstrak deterministik (`chess.js` + Stockfish) sebelum dikirim ke **Google Gemini API** (`@google/genai` Interactions API) agar bebas halusinasi taktis.
   - Pelacak lokal pemakaian token API (`interaction.usage`) di Pengaturan.

4. **Analisis Mandiri, Buku Teori ECO 3.911 Jalur & Opening Explorer (`src/data/openings.ts`, `src/components/OpeningExplorerView.tsx`)**
   - Buku pembukaan lokal berbasis dataset publik **CC0 `lichess-org/chess-openings`** berisi **3.911 jalur ECO (A00–E99 + jalur utama klub/master)** dan **8.125 hash posisi unik** (mendukung deteksi **transposisi FEN** dalam $O(1)$) lengkap dengan **Katalog Pencarian ECO Interaktif** di tab Explorer (cari berdasarkan nama, kode ECO, volume A–E, atau notasi langkah, lalu muat langsung ke papan).
   - Mainkan bidak Putih maupun Hitam sendiri di papan dengan **EvalBar**, auto-evaluasi Stockfish MultiPV 3, **Akurasi Putih & Akurasi Hitam**, grafik keunggulan *drag scrubbing*, import **FEN**, dan database **Opening Explorer Lichess** (`Master` & `Klub 1600–2500`).

5. **Review Game dari Link Chess.com / PGN + Scouting Akun + Ekspor PDF/Markdown (`src/components/LinkGameReviewView.tsx`, `src/components/ScoutingView.tsx`, `src/components/GameReviewView.tsx`)**
   - **Menu Review Link / PGN:** Tempel tautan partai Chess.com (`chess.com/game/live/...`, `/analysis/game/...`, `/game/daily/...`) atau tempel PGN langsung untuk menjalankan review penuh **Mendalam (D14)** bagi Putih & Hitam dengan Stockfish WASM, EvalBar, poin materi, panah langkah terbaik, dan tanya-jawab AI Gemini. Resolver otomatis mengecek cache lokal, parameter `?username=`, dan arsip resmi `api.chess.com/pub` per pemain.
   - **Scouting Akun Chess.com:** Masukkan username atau tautan profil Chess.com (misal `https://www.chess.com/member/thegreattomo` atau `TheGreatTomo`) untuk menarik profil, liga, umur akun, rating sepanjang masa, tren 30 hari, opening favorit Putih/Hitam, dan daftar partai terbaru langsung dari PubAPI Chess.com (sequential fetch + cache lokal 15 menit).
   - **Review Partai Mandiri (Putih & Hitam):** Klik **Review** pada partai mana pun di daftar 30 hari maupun grafik tren untuk membedah setiap langkah kedua pemain dengan **Stockfish WASM** (akurasi ganda Putih & Hitam, klasifikasi 10 tingkat, grafik keunggulan *drag scrubbing*, panah koreksi, tombol **Langkah Terbaik Komputer** MultiPV 3 di setiap ply, momen krusial, dan tanya jawab AI Gemini) langsung di dalam aplikasi tanpa membuka tab Chess.com. Partai yang belum direview di Chess.com (`-`) otomatis diperbarui akurasinya dengan hasil engine lokal yang dipakai (tersimpan persisten di browser), dan otomatis diganti dengan akurasi resmi Chess.com bila partai tersebut sudah direview di Chess.com.
   - Deteksi kelemahan deterministik (opening rentan, manajemen waktu, ketimpangan warna, panjang partai, streak/tilt, gap rating) plus **Scan Blunder Stockfish WASM** opsional pada sampel kekalahan terbaru.
   - Ringkasan & strategi persiapan disusun oleh **Gemini API** (dengan fallback deterministik saat offline/tanpa API key) serta mendukung ekspor laporan ke **Markdown (`.md`)** dan **PDF** (`@media print`).

6. **Papan Kustom / Board Editor (`src/components/CustomBoardView.tsx`, `src/utils/boardEditor.ts`)**
   - Letakkan, geser, atau hapus buah catur di petak mana pun (klik maupun drag & drop), atur giliran jalan, hak rokade, en passant, preset cepat, atau muat/salin FEN dua arah.
   - Validator legalitas ketat (jumlah Raja, Raja bersebelahan, pion baris 1/8, dan cek Raja lawan tidak sedang skak sebelum giliran) melindungi Stockfish WASM dari FEN ilegal, lalu menampilkan **EvalBar**, **panah hijau/biru**, dan **Top 3 Langkah Terbaik Stockfish** (Depth 14–18), mode **Uji Langkah** langsung, serta tombol **Lawan Stockfish dari Posisi Ini** ke tab Bermain.

7. **Akademi Interaktif (33 Modul / 66 Latihan)** & **Tema UI Dinamis**
   - 33 modul terkurasi lintas Pembukaan (16 — mencakup seluruh keluarga utama 1.e4, 1.d4, sayap 1.c4/1.Nf3, hipermodern, hingga Senjata Kejutan & Gambit), Taktik (6), Strategi Middlegame (6), dan Endgame (5) dengan 66 latihan praktik terverifikasi (`chess.js`), serta 3 tema papan yang menyelaraskan seluruh warna UI (*Turnamen Hijau*, *Kayu Klasik*, *Modern Biru*) dan panah kalkulasi klik-kanan.

## Menjalankan & Memverifikasi Secara Lokal

```bash
npm install
npm run dev
npm run verify:curriculum
npm run verify:fide
npm run verify:classifier
npm run verify:scouting
npm run verify:editor
npm run verify:material
npm run build
```
