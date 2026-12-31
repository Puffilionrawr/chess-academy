import type { AcademyLesson } from '../types/chess';

export const ACADEMY_LESSONS: AcademyLesson[] = [
  // =========================================================================
  // 1. PEMBUKAAN (OPENING)
  // =========================================================================
  {
    id: 'opening-principles',
    category: 'opening',
    level: 'Dasar',
    order: 1,
    title: '3 Prinsip Emas Pembukaan',
    subtitle: 'Kendali pusat, pengembangan cepat, dan keamanan raja',
    estimatedMinutes: 6,
    summary:
      'Sebagian besar kekalahan di tingkat pemula terjadi dalam 10 langkah pertama bukan karena kurang hafal teori, melainkan karena melanggar prinsip dasar pembukaan. Kuasai tiga pilar ini sebelum menghafal jalur panjang.',
    keyPrinciples: [
      'Kuasai pusat papan (d4, e4, d5, e5) dengan pion dan perwira ringan agar ruang gerak lebih luas.',
      'Kembangkan Kuda dan Gajah dengan cepat menuju petak aktif; hindari menggerakkan perwira yang sama dua kali tanpa alasan taktis.',
      'Segera rokade untuk mengamankan Raja sekaligus menghubungkan kedua Benteng.',
      'Jangan keluarkan Menteri terlalu dini karena mudah menjadi sasaran perwira lawan sambil kehilangan tempo.',
    ],
    commonMistakes: [
      'Mendorong terlalu banyak pion sayap (a3, h3, f6) sebelum perwira keluar.',
      'Mengejar jebakan murahan (seperti Scholar\'s Mate) yang justru membuat Menteri terkejar.',
      'Menunda rokade saat pusat papan mulai terbuka.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'e2e4',
        san: 'e4',
        explanation: 'Putih langsung menempati pusat e4, mengontrol d5, serta membuka jalur bagi Gajah f1 dan Menteri d1.',
        arrows: [{ from: 'e4', to: 'd5', color: 'green' }],
      },
      {
        uci: 'e7e5',
        san: 'e5',
        explanation: 'Hitam membalas secara simetris untuk merebut bagian pusat yang setara.',
        arrows: [{ from: 'e5', to: 'd4', color: 'blue' }],
      },
      {
        uci: 'g1f3',
        san: 'Nf3',
        explanation: 'Pengembangan Kuda ke petak paling alami: mengontrol pusat d4 dan e5 sekaligus menyerang pion e5 dengan tempo.',
        arrows: [{ from: 'f3', to: 'e5', color: 'green' }],
      },
      {
        uci: 'b8c6',
        san: 'Nc6',
        explanation: 'Hitam melindungi pion e5 sekaligus mengembangkan perwira ringan (bukan dengan f6 yang melemahkan raja!).',
        arrows: [{ from: 'c6', to: 'e5', color: 'blue' }],
      },
      {
        uci: 'f1c4',
        san: 'Bc4',
        explanation: 'Gajah berkembang aktif membidik petak paling lemah di kamp Hitam, yaitu f7 (hanya dijaga oleh Raja).',
        arrows: [{ from: 'c4', to: 'f7', color: 'amber' }],
      },
      {
        uci: 'f8c5',
        san: 'Bc5',
        explanation: 'Hitam ikut mengembangkan Gajah menuju diagonal aktif dan membuka jalur rokade.',
      },
      {
        uci: 'e1g1',
        san: 'O-O',
        explanation: 'Raja Putih segera aman di sudut papan dan Benteng f1 siap aktif menuju file pusat.',
      },
      {
        uci: 'g8f6',
        san: 'Nf6',
        explanation: 'Hitam menyelesaikan pengembangan sayap raja dan menyerang balik pion e4.',
      },
      {
        uci: 'd2d3',
        san: 'd3',
        explanation: 'Pion d3 melindungi e4 dengan solid sambil membuka diagonal untuk Gajah gelap c1.',
      },
      {
        uci: 'e8g8',
        san: 'O-O',
        explanation: 'Kedua pihak selesai mengamankan raja. Inilah bentuk pembukaan yang sehat dan siap masuk middlegame.',
      },
    ],
    drills: [
      {
        id: 'drill-opening-damiano',
        title: 'Hukum Pelanggaran Pion f6 (Damiano)',
        prompt: 'Hitam baru saja bermain 2...f6?? alih-alih Nc6, melemahkan diagonal e8-h5. Temukan taktik hukuman untuk Putih!',
        fen: 'rnbqkbnr/pppp2pp/5p2/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3',
        playerColor: 'w',
        solutionUci: ['f3e5', 'f6e5', 'd1h5', 'g7g6', 'h5e5'],
        hint: 'Pion f6 sebenarnya tidak benar-benar menjaga e5 karena diagonal h5-e8 terbuka lebar. Pertimbangkan pengorbanan Kuda!',
        successExplanation:
          'Tepat! 3.Nxe5! menghukum 2...f6 secara telak. Jika Hitam menerima kuda dengan fxe5, 4.Qh5+ g6 5.Qxe5+ melakukan garpu terhadap Raja e8 dan Benteng h8.',
        arrowsOnHint: [{ from: 'f3', to: 'e5', color: 'green' }],
      },
      {
        id: 'drill-opening-scholars',
        title: 'Menangkis Serangan Menteri Dini',
        prompt: 'Putih mencoba jebakan Scholar\'s Mate (ancaman Qxf7#). Tangkis ancaman skakmat sambil merebut tempo pengembangan!',
        fen: 'r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3',
        playerColor: 'b',
        solutionUci: ['g7g6', 'h5f3', 'g8f6'],
        hint: 'Usir Menteri Putih di h5 sambil menutup jalur diagonal menuju f7, lalu blokir ancaman di file-f dengan Kuda.',
        successExplanation:
          'Sempurna! 3...g6! mengusir Menteri dengan tempo, dan setelah 4.Qf3, langkah 4...Nf6! memblokir skakmat sekaligus mengembangkan Kuda. Hitam kini unggul pengembangan.',
        arrowsOnHint: [{ from: 'g7', to: 'g6', color: 'green' }],
      },
    ],
  },
  {
    id: 'opening-italian',
    category: 'opening',
    level: 'Menengah',
    order: 2,
    title: 'Pembukaan Italia & Serangan Fried Liver',
    subtitle: 'Menyerang titik lemah f7 dan cara bertahan yang akurat',
    estimatedMinutes: 8,
    summary:
      'Pembukaan Italia (1.e4 e5 2.Nf3 Nc6 3.Bc4) adalah sekolah terbaik untuk memahami serangan langsung ke titik f7 sekaligus permainan strategis klasik. Di jalur Two Knights (3...Nf6 4.Ng5), satu kesalahan kecil berujung kehancuran fatal.',
    keyPrinciples: [
      'Petak f7 (atau f2 untuk Putih) adalah target paling rentan di awal permainan karena hanya dijaga Raja.',
      'Saat diserang 4.Ng5, Hitam WAJIB memotong diagonal Gajah c4 dengan 4...d5!.',
      'Setelah 5.exd5, jangan makan kembali dengan 5...Nxd5?? karena membuka pengorbanan mematikan 6.Nxf7! (Fried Liver).',
      'Respons akurat Hitam adalah 5...Na5! (Pertahanan Polerio) untuk mengganggu Gajah c4 dan merebut inisiatif.',
    ],
    commonMistakes: [
      'Memainkan 5...Nxd5?? melawan Ng5 dan jatuh langsung ke Fried Liver Attack.',
      'Menghabiskan tempo dengan h6 terlalu awal tanpa memperhatikan pusat.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      { uci: 'e2e4', san: 'e4', explanation: 'Putih membuka pusat.' },
      { uci: 'e7e5', san: 'e5', explanation: 'Hitam membalas di pusat.' },
      { uci: 'g1f3', san: 'Nf3', explanation: 'Mengembangkan Kuda dan menyerang e5.' },
      { uci: 'b8c6', san: 'Nc6', explanation: 'Melindungi pion e5.' },
      { uci: 'f1c4', san: 'Bc4', explanation: 'Pembukaan Italia: Gajah menargetkan f7.' },
      { uci: 'g8f6', san: 'Nf6', explanation: 'Pertahanan Dua Kuda: Hitam langsung menyerang balik pion e4.' },
      {
        uci: 'f3g5',
        san: 'Ng5',
        explanation: 'Putih langsung mengincar f7 dengan dua perwira (Bc4 + Ng5). Ancaman nyata!',
        arrows: [
          { from: 'g5', to: 'f7', color: 'red' },
          { from: 'c4', to: 'f7', color: 'red' },
        ],
      },
      {
        uci: 'd7d5',
        san: 'd5',
        explanation: 'Satu-satunya cara sehat bertahan: memblokir diagonal Gajah c4 ke f7.',
        arrows: [{ from: 'd7', to: 'd5', color: 'green' }],
      },
      { uci: 'e4d5', san: 'exd5', explanation: 'Putih merebut pion pusat dan menyerang Kuda c6.' },
      {
        uci: 'c6a5',
        san: 'Na5!',
        explanation: 'Kunci teori tingkat menengah: hindari Nxd5?? dan langsung serang Gajah c4 dengan tempo!',
        arrows: [{ from: 'a5', to: 'c4', color: 'green' }],
      },
      { uci: 'c4b5', san: 'Bb5+', explanation: 'Putih membalas dengan skak untuk mempertahankan struktur.' },
      { uci: 'c7c6', san: 'c6', explanation: 'Hitam menutup skak dan memaksa pembongkaran struktur pion.' },
      { uci: 'd5c6', san: 'dxc6', explanation: 'Putih mengambil pion kedua.' },
      {
        uci: 'b7c6',
        san: 'bxc6',
        explanation: 'Hitam mengorbankan satu pion namun mendapat pasangan perwira sangat aktif dan inisiatif kuat.',
      },
    ],
    drills: [
      {
        id: 'drill-italian-fried-liver',
        title: 'Eksekusi Fried Liver Attack',
        prompt: 'Hitam baru saja blunder dengan 5...Nxd5??. Luncurkan pengorbanan klasik yang memaksa Raja Hitam keluar ke lapangan terbuka!',
        fen: 'r1bqkb1r/ppp2ppp/2n5/3np1N1/2B5/8/PPPP1PPP/RNBQK2R w KQkq - 0 6',
        playerColor: 'w',
        solutionUci: ['g5f7', 'e8f7', 'd1f3'],
        hint: 'Korbankan Kuda di f7 untuk menarik Raja keluar, lalu gunakan Menteri untuk skak sambil menyerang Kuda d5 yang terpaku.',
        successExplanation:
          'Brilian! 6.Nxf7! Kxf7 7.Qf3+! menyerang Raja sekaligus Kuda d5 yang tidak bisa bergerak karena terpaku ke Raja. Hitam berada dalam tekanan luar biasa.',
        arrowsOnHint: [
          { from: 'g5', to: 'f7', color: 'green' },
          { from: 'd1', to: 'f3', color: 'amber' },
        ],
      },
      {
        id: 'drill-italian-polerio',
        title: 'Bertahan Akurat Melawan 4.Ng5',
        prompt: 'Putih baru saja bermain 5.exd5. Jangan jatuh ke jebakan Fried Liver (5...Nxd5??). Temukan langkah balasan terbaik Hitam!',
        fen: 'r1bqkb1r/ppp2ppp/2n2n2/3Pp1N1/2B5/8/PPPP1PPP/RNBQK2R b KQkq - 0 5',
        playerColor: 'b',
        solutionUci: ['c6a5'],
        hint: 'Alih-alih merebut d5 dengan Kuda f6, pindahkan Kuda yang sedang diserang untuk menekan Gajah Putih di c4.',
        successExplanation:
          'Akurat! 5...Na5! adalah jalur utama para master untuk menetralisir serangan Ng5 dan membalikkan inisiatif.',
        arrowsOnHint: [{ from: 'c6', to: 'a5', color: 'green' }],
      },
    ],
  },
  {
    id: 'opening-queens-gambit',
    category: 'opening',
    level: 'Menengah',
    order: 3,
    title: 'Gambit Menteri (1.d4 d5 2.c4)',
    subtitle: 'Menguasai pusat strategis dan memahami jebakan klasiknya',
    estimatedMinutes: 8,
    summary:
      'Berbeda dari 1.e4 yang tajam secara taktis sejak dini, Gambit Menteri adalah fondasi permainan posisional. Putih menukar pion sayap c4 untuk menyingkirkan pion pusat Hitam d5.',
    keyPrinciples: [
      'Gambit Menteri bukan pengorbanan sejati: jika Hitam memakan 2...dxc4, Putih mudah merebutnya kembali.',
      'Jika Hitam mencoba mempertahankan pion c4 dengan ...b5, sayap menterinya akan runtuh secara taktis.',
      'Di Gambit Menteri Ditolak (2...e6), perhatikan paku Bg5 terhadap Kuda f6 serta ancaman balasan taktis di pusat d5.',
    ],
    commonMistakes: [
      'Berusaha mati-matian mempertahankan pion c4 setelah 2...dxc4 dengan 3...b5?.',
      'Terburu-buru mengambil pion d5 (Nxd5??) tanpa menghitung apakah Kuda f6 benar-benar terpaku.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      { uci: 'd2d4', san: 'd4', explanation: 'Pion d4 langsung terlindungi oleh Menteri dan mengontrol e5 serta c5.' },
      { uci: 'd7d5', san: 'd5', explanation: 'Hitam menghentikan dorongan e4 Putih secara langsung.' },
      {
        uci: 'c2c4',
        san: 'c4',
        explanation: 'Gambit Menteri: Putih menekan pusat d5 menggunakan pion sayap.',
        arrows: [{ from: 'c4', to: 'd5', color: 'green' }],
      },
      { uci: 'e7e6', san: 'e6', explanation: 'Gambit Menteri Ditolak (QGD): Hitam menjaga d5 dengan kokoh.' },
      { uci: 'b1c3', san: 'Nc3', explanation: 'Menambah tekanan terhadap petak pusat d5 dan e4.' },
      { uci: 'g8f6', san: 'Nf6', explanation: 'Hitam mengembangkan Kuda dan memperkuat d5.' },
      {
        uci: 'c1g5',
        san: 'Bg5',
        explanation: 'Putih memaku Kuda f6 (penjaga utama d5) ke Menteri Hitam.',
        arrows: [{ from: 'g5', to: 'd8', color: 'amber' }],
      },
      { uci: 'f8e7', san: 'Be7', explanation: 'Hitam melepaskan paku dan membuka jalan rokade.' },
      { uci: 'e2e3', san: 'e3', explanation: 'Memperkuat d4 dan membuka diagonal Gajah f1 untuk merebut c4 bila perlu.' },
      { uci: 'e8g8', san: 'O-O', explanation: 'Hitam mengamankan Raja.' },
      { uci: 'g1f3', san: 'Nf3', explanation: 'Pengembangan alami menuju pusat.' },
      { uci: 'b8d7', san: 'Nbd7', explanation: 'Hitam siap menantang pusat Putih nantinya dengan c5 atau c6.' },
    ],
    drills: [
      {
        id: 'drill-qga-trap',
        title: 'Menghukum Keserakahan di QGA',
        prompt: 'Hitam mencoba mempertahankan pion c4 dengan ...b5 dan ...c6, lalu memakan cxb5??. Temukan langkah Putih yang memenangkan materi di sayap menteri!',
        fen: 'rnbqkbnr/p3pppp/8/1p6/2pP4/4P3/1P3PPP/RNBQKBNR w KQkq - 0 6',
        playerColor: 'w',
        solutionUci: ['d1f3'],
        hint: 'Lihat diagonal panjang a8-h1 yang terbuka lebar setelah pion b7 dan c7 bergerak!',
        successExplanation:
          'Tepat sasaran! 6.Qf3! menyerang Benteng a8 secara langsung. Hitam tidak bisa menyelamatkan Benteng tanpa kehilangan Kuda (6...Nc6 7.Qxc6+ Bd7 8.Qf3).',
        arrowsOnHint: [
          { from: 'd1', to: 'f3', color: 'green' },
          { from: 'f3', to: 'a8', color: 'red' },
        ],
      },
      {
        id: 'drill-qgd-elephant',
        title: 'Jebakan Gajah (Elephant Trap) di QGD',
        prompt: 'Putih serakah memakan 6.Nxd5?? mengira Kuda Hitam di f6 terpaku ke Menteri d8. Buktikan perhitungan Putih salah total!',
        fen: 'r1bqkb1r/pppn1ppp/5n2/3N2B1/3P4/8/PP2PPPP/R2QKBNR b KQkq - 0 6',
        playerColor: 'b',
        solutionUci: ['f6d5', 'g5d8', 'f8b4', 'd1d2', 'b4d2'],
        hint: 'Abaikan ancaman terhadap Menteri d8! Setelah memakan Kuda d5, lihat skak mematikan dari Gajah f8.',
        successExplanation:
          'Luar biasa! Setelah 6...Nxd5! 7.Bxd8 Bb4+! 8.Qd2 Bxd2+ 9.Kxd2 Kxd8, Hitam merebut kembali Menteri dan unggul satu perwira penuh!',
        arrowsOnHint: [
          { from: 'f6', to: 'd5', color: 'green' },
          { from: 'f8', to: 'b4', color: 'amber' },
        ],
      },
    ],
  },

  // =========================================================================
  // 2. TAKTIK (TACTICS)
  // =========================================================================
  {
    id: 'tactics-fork',
    category: 'tactics',
    level: 'Dasar',
    order: 4,
    title: 'Garpu (Fork) & Serangan Ganda',
    subtitle: 'Menyerang dua target sekaligus untuk memaksa keuntungan materi',
    estimatedMinutes: 7,
    summary:
      'Garpu adalah motif taktik paling sering muncul di semua level. Satu buah menyerang dua atau lebih target lawan secara bersamaan sehingga lawan hanya mampu menyelamatkan salah satunya.',
    keyPrinciples: [
      'Kuda adalah raja garpu karena pola geraknya tidak bisa diblokir dan tidak terancam oleh perwira yang diserangnya.',
      'Garpu dengan pion sangat mematikan karena pion berharga paling rendah sehingga pertukaran hampir pasti menguntungkan.',
      'Selalu periksa apakah garpu bisa dipersiapkan lewat "pengorbanan penarik" (attraction) yang memaksa buah lawan masuk ke petak garpu.',
    ],
    commonMistakes: [
      'Lupa memeriksa apakah lawan punya langkah antara (intermezzo / skak) untuk kabur dari garpu.',
      'Menempatkan Raja dan Benteng atau Menteri di warna petak yang sama, mengundang garpu Kuda.',
    ],
    demoStartFen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'f3e5',
        san: 'Nxe5!',
        explanation: 'Trik Garpu Pusat (Center Fork Trick): Putih mengorbankan Kuda sementara untuk memancing Kuda c6 ke petak e5.',
        arrows: [{ from: 'f3', to: 'e5', color: 'green' }],
      },
      {
        uci: 'c6e5',
        san: 'Nxe5',
        explanation: 'Jika Hitam memakan kembali, kini Gajah c5 dan Kuda e5 berdiri sejajar di baris ke-5.',
      },
      {
        uci: 'd2d4',
        san: 'd4!',
        explanation: 'Garpu Pion! Pion d4 menyerang Gajah c5 sekaligus Kuda e5. Putih merebut kembali perwiranya dengan kendali pusat mutlak.',
        arrows: [
          { from: 'd4', to: 'c5', color: 'red' },
          { from: 'd4', to: 'e5', color: 'red' },
        ],
      },
    ],
    drills: [
      {
        id: 'drill-fork-royal',
        title: 'Garpu Kuda di Petak c7',
        prompt: 'Raja Hitam masih tertinggal di pusat e8 dan petak c7 tidak terjaga. Temukan garpu Kuda yang memenangkan Benteng!',
        fen: 'r3k2r/ppp2ppp/2n2n2/3Np1q1/2B1P3/8/PPPP1PPP/R1BQK2R w KQkq - 0 8',
        playerColor: 'w',
        solutionUci: ['d5c7', 'e8e7', 'c7a8'],
        hint: 'Periksa petak c7: melompat ke sana dengan Kuda d5 akan langsung memberi skak sekaligus mengincar sudut papan.',
        successExplanation:
          'Tepat! 1.Nxc7+ melakukan garpu terhadap Raja e8 dan Benteng a8. Karena skak wajib direspons, Putih bebas memakan Benteng di a8.',
        arrowsOnHint: [
          { from: 'd5', to: 'c7', color: 'green' },
          { from: 'c7', to: 'a8', color: 'red' },
        ],
      },
      {
        id: 'drill-fork-center-trick',
        title: 'Eksekusi Center Fork Trick',
        prompt: 'Gajah Hitam di c5 tidak terlindungi. Gunakan pengorbanan sementara untuk menciptakan garpu pion di pusat!',
        fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5',
        playerColor: 'w',
        solutionUci: ['f3e5', 'c6e5', 'd2d4'],
        hint: 'Tarik Kuda c6 ke petak e5 terlebih dahulu agar sejajar dengan Gajah c5, baru dorong pion d4.',
        successExplanation:
          'Bagus! Taktik 1.Nxe5! Nxe5 2.d4! menghancurkan pusat Hitam dan menjadi senjata wajib saat menghadapi Pembukaan Empat Kuda/Italia.',
        arrowsOnHint: [{ from: 'f3', to: 'e5', color: 'green' }],
      },
    ],
  },
  {
    id: 'tactics-pin-skewer',
    category: 'tactics',
    level: 'Dasar',
    order: 5,
    title: 'Paku (Pin) & Tusuk Sate (Skewer)',
    subtitle: 'Melumpuhkan perwira lawan dan menembus barisan berharga',
    estimatedMinutes: 7,
    summary:
      'Paku dan Tusuk Sate sama-sama memanfaatkan perwira jarak jauh (Gajah, Benteng, Menteri) pada satu garis lurus. Bedanya: pada Pin buah yang lebih murah ada di depan; pada Skewer buah yang lebih mahal ada di depan.',
    keyPrinciples: [
      'Pin Absolut (ke Raja) melumpuhkan perwira 100% secara aturan. Buah yang terpaku kehilangan kekuatan membela petak lain.',
      'Prinsip emas terhadap buah terpaku: tambahkan terus penyerang, terutama dengan pion atau perwira bernilai lebih rendah.',
      'Skewer memaksa Raja atau Menteri menghindar sehingga perwira bernilai tinggi di belakangnya jatuh gratis.',
    ],
    commonMistakes: [
      'Terburu-buru menukar perwira pemaku alih-alih mempertahankan tekanan dan menambah penyerang.',
      'Menempatkan Raja dan Benteng pada diagonal atau baris yang sama di fase endgame.',
    ],
    demoStartFen: 'r2qkb1r/ppp2ppp/2np1n2/4p1B1/2B1P3/2N2N2/PPP2PPP/R2QK2R w KQkq - 0 6',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'c3d5',
        san: 'Nd5!',
        explanation: 'Kuda f6 sedang terpaku ke Menteri d8 oleh Gajah g5. Putih menerapkan prinsip: tambah penyerang pada buah yang terpaku!',
        arrows: [
          { from: 'g5', to: 'd8', color: 'amber' },
          { from: 'd5', to: 'f6', color: 'green' },
        ],
      },
      {
        uci: 'f8e7',
        san: 'Be7',
        explanation: 'Hitam terpaksa melepaskan paku agar tidak rusak struktur sayap rajanya.',
      },
      {
        uci: 'd5e7',
        san: 'Nxe7',
        explanation: 'Putih merebut pasangan Gajah Hitam dan meninggalkan posisi Hitam lemah di petak gelap.',
      },
    ],
    drills: [
      {
        id: 'drill-pin-absolute',
        title: 'Paku Absolut Memenangkan Menteri',
        prompt: 'Menteri Hitam berada di file yang sama dengan Rajanya di e8. Temukan langkah paku absolut yang mengunci Menteri Hitam!',
        fen: '4k3/ppp2ppp/8/4q3/1B6/8/PPP2PPP/3R2K1 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['d1e1'],
        hint: 'Gajah Putih di b4 menjaga petak e1 secara diagonal. Manfaatkan file-e!',
        successExplanation:
          'Tepat! 1.Re1! memaku Menteri e5 secara absolut ke Raja e8. Karena Gajah b4 melindungi Benteng e1, Hitam terpaksa menukar Menterinya dengan Benteng.',
        arrowsOnHint: [
          { from: 'd1', to: 'e1', color: 'green' },
          { from: 'b4', to: 'e1', color: 'blue' },
        ],
      },
      {
        id: 'drill-skewer-bishop',
        title: 'Tusuk Sate Diagonal',
        prompt: 'Raja Hitam dan Bentengnya berdiri di diagonal yang sama. Temukan langkah Tusuk Sate (Skewer) untuk merebut Benteng!',
        fen: '6r1/pp5p/4k3/8/8/8/PP4PP/3B2K1 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['d1b3', 'e6f6', 'b3g8'],
        hint: 'Cari petak bagi Gajah d1 untuk memberi skak pada Raja e6 sambil menembus ke g8.',
        successExplanation:
          'Sempurna! 1.Bb3+! menusuk Raja e6 sekaligus Benteng g8. Saat Raja minggir, Benteng g8 jatuh gratis.',
        arrowsOnHint: [
          { from: 'd1', to: 'b3', color: 'green' },
          { from: 'b3', to: 'g8', color: 'red' },
        ],
      },
    ],
  },
  {
    id: 'tactics-mate-patterns',
    category: 'tactics',
    level: 'Menengah',
    order: 6,
    title: 'Pola Skakmat Wajib: Back Rank & Smothered Mate',
    subtitle: 'Mengenali motif eksekusi paksa yang sering membalikkan keadaan',
    estimatedMinutes: 9,
    summary:
      'Pemain tingkat mahir tidak menghitung semua variasi dari nol; mereka mengenali pola skakmat secara instan. Back Rank Mate (skakmat baris belakang) dan Smothered Mate (skakmat tercekik) adalah dua pola paling terkenal dalam sejarah catur.',
    keyPrinciples: [
      'Back Rank Mate terjadi saat Raja terkurung oleh tiga pion pelindungnya sendiri tanpa "lubang napas" (luft).',
      'Gunakan teknik Pengalihan (Deflection) untuk menarik pembela baris belakang agar meninggalkan tugasnya.',
      'Smothered Mate (Philidor\'s Legacy) mengombinasikan skak ganda (Double Check) dengan pengorbanan Menteri untuk mencekik Raja dengan perwiranya sendiri.',
    ],
    commonMistakes: [
      'Melupakan bahaya baris belakang di middlegame/endgame saat Benteng meninggalkan baris 1/8.',
      'Tidak memeriksa langkah skak ganda yang membuat lawan mustahil memakan perwira penyerang.',
    ],
    demoStartFen: 'r4rk1/ppp2Npp/8/3Q4/8/8/PPP2PPP/6K1 w - - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'f7h6',
        san: 'Nh6++!',
        explanation: 'Skak Ganda (Double Check)! Kuda h6 dan Menteri d5 bersamaan menyerang Raja g8. Hitam tidak bisa memakan Kuda dengan pion g7!',
        arrows: [
          { from: 'd5', to: 'g8', color: 'red' },
          { from: 'h6', to: 'g8', color: 'green' },
        ],
      },
      {
        uci: 'g8h8',
        san: 'Kh8',
        explanation: 'Satu-satunya langkah legal Hitam adalah mundur ke pojok h8.',
      },
      {
        uci: 'd5g8',
        san: 'Qg8+!!',
        explanation: 'Pengorbanan Menteri legendaris! Raja h8 tidak boleh memakan Menteri karena dijaga Kuda h6.',
        arrows: [
          { from: 'd5', to: 'g8', color: 'green' },
          { from: 'h6', to: 'g8', color: 'blue' },
        ],
      },
      {
        uci: 'f8g8',
        san: 'Rxg8',
        explanation: 'Hitam dipaksa menutup ruang pelarian Rajanya sendiri dengan Benteng.',
      },
      {
        uci: 'h6f7',
        san: 'Nf7#!!',
        explanation: 'Skakmat Tercekik (Smothered Mate)! Raja Hitam mati total terkurung oleh buahnya sendiri.',
        arrows: [{ from: 'f7', to: 'h8', color: 'red' }],
      },
    ],
    drills: [
      {
        id: 'drill-mate-backrank',
        title: 'Pengalihan & Back Rank Mate',
        prompt: 'Benteng Hitam di e8 terbebani tugas menjaga Menteri e7 sekaligus baris belakang. Temukan langkah paksa Putih!',
        fen: '4r1k1/4qppp/8/8/8/8/5PPP/3QR1K1 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['e1e7', 'e8e7', 'd1d8', 'e7e8', 'd8e8'],
        hint: 'Jika Benteng e8 meninggalkan baris ke-8, Menteri Putih bisa langsung menyerbu d8.',
        successExplanation:
          'Eksekusi sempurna! 1.Rxe7! mengalihkan Benteng e8 (jika tidak dimakan, Hitam kalah Menteri). Setelah 1...Rxe7 2.Qd8+ Re8 3.Qxe8# terjadi Back Rank Mate.',
        arrowsOnHint: [{ from: 'e1', to: 'e7', color: 'green' }],
      },
      {
        id: 'drill-mate-smothered',
        title: 'Eksekusi Smothered Mate (Philidor\'s Legacy)',
        prompt: 'Praktikkan sendiri kombinasi skak ganda dan pengorbanan Menteri untuk skakmat dalam 3 langkah!',
        fen: '5rk1/5Npp/8/8/2Q5/8/5PPP/6K1 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['f7h6', 'g8h8', 'c4g8', 'f8g8', 'h6f7'],
        hint: 'Mulai dengan skak ganda (Nh6++!), lalu korbankan Menteri tepat di depan Raja (Qg8+!).',
        successExplanation:
          'Luar biasa! Kamu baru saja mengeksekusi salah satu pola skakmat paling ikonik dalam catur: 1.Nh6++ Kh8 2.Qg8+! Rxg8 3.Nf7#.',
        arrowsOnHint: [{ from: 'f7', to: 'h6', color: 'green' }],
      },
    ],
  },

  // =========================================================================
  // 3. STRATEGI MIDDLEGAME (STRATEGY)
  // =========================================================================
  {
    id: 'strategy-outposts',
    category: 'strategy',
    level: 'Menengah',
    order: 7,
    title: 'Pos Terdepan (Outpost) & Perwira Baik vs Buruk',
    subtitle: 'Mendominasi papan lewat keunggulan strategis jangka panjang',
    estimatedMinutes: 8,
    summary:
      'Ketika tidak ada taktik langsung, pemain mahir menang lewat strategi. Pos Terdepan (Outpost) adalah petak di wilayah lawan (biasanya baris ke-5 atau ke-6) yang tidak bisa lagi diusir oleh pion lawan dan terlindungi oleh pion kita.',
    keyPrinciples: [
      'Kuda di pos terdepan pusat (seperti d5 atau e5) sering bernilai setara Benteng karena melumpuhkan seluruh kamp lawan.',
      'Singkirkan terlebih dahulu perwira lawan yang mengontrol petak outpost sebelum menanamkan Kuda di sana.',
      'Gajah Buruk adalah Gajah yang terhalang oleh pion-pionnya sendiri di warna petak yang sama. Tukarkan Gajah burukmu dan pertahankan Kuda kuatmu.',
    ],
    commonMistakes: [
      'Menukar Kuda dominan di pusat dengan Gajah lawan yang pasif.',
      'Mendorong pion sembarangan hingga menciptakan "lubang" permanen (hole) di petak depan pion sendiri.',
    ],
    demoStartFen: 'r2q1rk1/pp2bppp/2np1n2/4p3/4P3/2N2N2/PPPB1PPP/R2Q1RK1 w - - 0 10',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'd2g5',
        san: 'Bg5',
        explanation: 'Petak d5 adalah "lubang" permanen Hitam karena pion c dan e sudah tidak bisa menjaganya. Kuda f6 adalah penjaga terakhir petak d5.',
        arrows: [
          { from: 'g5', to: 'f6', color: 'amber' },
          { from: 'c3', to: 'd5', color: 'green' },
        ],
      },
      {
        uci: 'h7h6',
        san: 'h6',
        explanation: 'Hitam mengusir Gajah g5, memberi alasan ideal bagi Putih untuk menyingkirkan penjaga d5.',
      },
      {
        uci: 'g5f6',
        san: 'Bxf6',
        explanation: 'Langkah strategis klasik: Putih rela menukar Gajah demi memusnahkan pengawal petak d5.',
      },
      {
        uci: 'e7f6',
        san: 'Bxf6',
        explanation: 'Gajah Hitam kini tidak lagi mengontrol d5.',
      },
      {
        uci: 'c3d5',
        san: 'Nd5!',
        explanation: 'Kuda mendarat di pos terdepan d5! Tidak ada pion Hitam yang bisa mengusirnya, sementara Kuda ini menekan seluruh sayap raja dan pusat.',
        arrows: [
          { from: 'd5', to: 'f6', color: 'green' },
          { from: 'd5', to: 'b6', color: 'green' },
        ],
      },
    ],
    drills: [
      {
        id: 'drill-strategy-outpost-setup',
        title: 'Singkirkan Penjaga Pos Terdepan',
        prompt: 'Petak d5 adalah pos terdepan impian bagi Kuda Putih di c3, tetapi Kuda Hitam di f6 masih mengawalnya. Eksekusi rencana 2 langkah strategis Putih!',
        fen: 'r2q1rk1/pp2bpp1/2np1n1p/4p1B1/4P3/2N2N2/PPP2PPP/R2Q1RK1 w - - 0 11',
        playerColor: 'w',
        solutionUci: ['g5f6', 'e7f6', 'c3d5'],
        hint: 'Tukar Gajah g5 dengan Kuda f6 terlebih dahulu, lalu segera tempati d5.',
        successExplanation:
          'Sangat strategis! Dengan 1.Bxf6 Bxf6 2.Nd5!, Putih mendapatkan Kuda monster permanen di d5 menghadapi Gajah Hitam yang terbentur pion d6/e5.',
        arrowsOnHint: [{ from: 'g5', to: 'f6', color: 'green' }],
      },
      {
        id: 'drill-strategy-good-knight',
        title: 'Kunci Gajah Buruk Lawan',
        prompt: 'Gajah Hitam di c8 terkunci di belakang pion petak terang (d6, e5). Putih punya Kuda kuat. Tempatkan Kuda Putih di pos terdepan absolut d5 untuk mendominasi total!',
        fen: '2b2rk1/pp3ppp/3p4/4p3/4P3/2N2P2/PPP3PP/3R2K1 w - - 0 18',
        playerColor: 'w',
        solutionUci: ['c3d5'],
        hint: 'Pion Hitam tidak bisa lagi menjaga petak d5 dan d6 adalah pion mundur (backward pawn) yang lemah.',
        successExplanation:
          'Tepat! 1.Nd5! menguasai pusat, mengancam garpu Ne7+, dan membuat Gajah c8 nyaris tidak punya petak aktif.',
        arrowsOnHint: [{ from: 'c3', to: 'd5', color: 'green' }],
      },
    ],
  },
  {
    id: 'strategy-open-files',
    category: 'strategy',
    level: 'Lanjutan',
    order: 8,
    title: 'File Terbuka & Benteng di Baris ke-7',
    subtitle: 'Menguasai jalur lalu lintas Benteng dan melumpuhkan lawan',
    estimatedMinutes: 8,
    summary:
      'Benteng tidak berguna jika terkurung di belakang pion sendiri. Rencana strategis klasik middlegame adalah merebut file terbuka, menggandakan Benteng, lalu menembus baris ke-7 ("Pigs on the 7th") untuk menyapu pion dasar lawan.',
    keyPrinciples: [
      'File terbuka = kolom tanpa pion putih maupun hitam. Letakkan Benteng di sana sebelum lawan melakukannya.',
      'Gandakan kedua Benteng (atau Benteng + Menteri) di file terbuka agar dominasi tidak bisa ditantang.',
      'Benteng di baris ke-7 (atau ke-2 untuk Hitam) bernilai sangat besar karena menyerang pangkal pion sekaligus memotong Raja lawan di baris belakang.',
    ],
    commonMistakes: [
      'Membiarkan Benteng pasif di a1/h1 sementara lawan menguasai satu-satunya file terbuka.',
      'Menukar semua Benteng tanpa tujuan saat sedang menguasai satu-satunya file terbuka.',
    ],
    demoStartFen: 'r4rk1/pp3ppp/2p5/8/8/2P2P2/PP4PP/3RR1K1 w - - 0 20',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'd1d7',
        san: 'Rd7!',
        explanation: 'Putih langsung menginvasi baris ke-7 lewat file-d terbuka, mengincar pion b7 sekaligus mengurung Raja Hitam di baris belakang.',
        arrows: [
          { from: 'd1', to: 'd7', color: 'green' },
          { from: 'd7', to: 'b7', color: 'amber' },
        ],
      },
      {
        uci: 'a8b8',
        san: 'Rab8',
        explanation: 'Benteng Hitam dipaksa menjadi penjaga pasif semata-mata demi menyelamatkan pion b7.',
      },
      {
        uci: 'e1e7',
        san: 'Ree7!',
        explanation: '"Pigs on the 7th"! Kedua Benteng Putih kini berduet di baris ke-7, saling melindungi sambil menekan f7 dan b7 secara bersamaan.',
        arrows: [
          { from: 'e1', to: 'e7', color: 'green' },
          { from: 'e7', to: 'f7', color: 'red' },
        ],
      },
      {
        uci: 'a7a5',
        san: 'a5',
        explanation: 'Hitam kehabisan langkah aktif; Benteng f8 pun terikat menjaga f7.',
      },
      {
        uci: 'd7b7',
        san: 'Rxb7!',
        explanation: 'Putih memanen pion b7! Setelah Rxb7 Rxb7, Putih unggul 1 pion bersih dengan Benteng tetap mendominasi baris ke-7.',
        arrows: [{ from: 'd7', to: 'b7', color: 'green' }],
      },
    ],
    drills: [
      {
        id: 'drill-openfile-7th',
        title: 'Invasi Baris ke-7 (Pigs on the 7th)',
        prompt: 'Putih sudah menguasai file-d terbuka sementara Benteng Hitam pasif. Terobos langsung ke baris ke-7 untuk melancarkan ancaman ganda!',
        fen: 'r5k1/pp3ppp/2p5/8/8/2P2P2/PP4PP/3R2K1 w - - 0 22',
        playerColor: 'w',
        solutionUci: ['d1d7'],
        hint: 'Letakkan Benteng di baris ke-7 agar langsung membidik pion b7 sekaligus mengurung Raja Hitam di baris ke-8.',
        successExplanation:
          'Akurat! 1.Rd7! menempatkan Benteng di baris paling aktif: menyerang pion b7, membatasi Raja Hitam, dan memaksa Benteng a8 menjadi penjaga pasif di b8.',
        arrowsOnHint: [
          { from: 'd1', to: 'd7', color: 'green' },
          { from: 'd7', to: 'b7', color: 'amber' },
        ],
      },
      {
        id: 'drill-openfile-double',
        title: 'Ganda Benteng di Baris ke-7',
        prompt: 'Satu Benteng Putih sudah berada di baris ke-7 (d7). Masukkan Benteng kedua ke baris ke-7 dengan ancaman mematikan ke f7 dan g7!',
        fen: '1r4k1/p2R1ppp/2p5/8/8/2P2P2/PP4PP/4R1K1 w - - 0 25',
        playerColor: 'w',
        solutionUci: ['e1e7'],
        hint: 'Gandakan kedua Benteng di baris ke-7 untuk menghancurkan benteng pion f7 Hitam.',
        successExplanation:
          'Dominasi mutlak! Dua Benteng di baris ke-7 ("Pigs on the 7th": Rd7 + Re7) menciptakan serangan tak terbendung terhadap f7 dan a7.',
        arrowsOnHint: [
          { from: 'e1', to: 'e7', color: 'green' },
          { from: 'e7', to: 'f7', color: 'red' },
        ],
      },
    ],
  },
  {
    id: 'strategy-pawn-structure',
    category: 'strategy',
    level: 'Lanjutan',
    order: 9,
    title: 'Struktur Pion & Terobosan Pion Lolos',
    subtitle: 'Membaca kelemahan pion dan menciptakan pion promosi paksa',
    estimatedMinutes: 9,
    summary:
      'Philidor berkata, "Pion adalah jiwa dari catur." Pion tidak bisa berjalan mundur, sehingga setiap dorongan mengubah karakter posisi secara permanen. Memahami pion terisolasi (IQP), pion lolos (passed pawn), dan terobosan pion (breakthrough) adalah syarat naik ke level lanjut.',
    keyPrinciples: [
      'Pion Lolos (Passed Pawn) tidak lagi terhalang oleh pion lawan di kolomnya maupun kolom sebelahnya. Ia adalah aset emas terutama di endgame.',
      'Untuk melumpuhkan Pion Terisolasi lawan (IQP), blokade petak tepat di depannya menggunakan Kuda.',
      'Terobosan 3 vs 3 pion (Pawn Breakthrough): korbankan pion tengah terlebih dahulu untuk menyingkirkan penjaga dan meloloskan satu pion menjadi Menteri.',
    ],
    commonMistakes: [
      'Membiarkan pion lolos lawan melaju tanpa blokade di petak depannya.',
      'Menganggap formasi 3 pion vs 3 pion di endgame raja+pion selalu remis.',
    ],
    demoStartFen: '8/5ppp/8/5PPP/8/1k6/8/1K6 w - - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'g5g6',
        san: 'g6!',
        explanation: 'Terobosan Pion Klasik (3 vs 3 Breakthrough): Putih mengorbankan pion tengah terlebih dahulu!',
        arrows: [{ from: 'g5', to: 'g6', color: 'green' }],
      },
      {
        uci: 'h7g6',
        san: 'hxg6',
        explanation: 'Jika Hitam memakan dengan hxg6 (atau fxg6), struktur pertahanannya pecah.',
      },
      {
        uci: 'f5f6',
        san: 'f6!',
        explanation: 'Pengorbanan kedua! Pion f6 memaksa pion g7 keluar jalur agar pion h5 bisa promosi.',
        arrows: [
          { from: 'f5', to: 'f6', color: 'green' },
          { from: 'h5', to: 'h8', color: 'amber' },
        ],
      },
      {
        uci: 'g7f6',
        san: 'gxf6',
        explanation: 'Hitam terpaksa memakan pion f6 (jika tidak, fxg7 langsung menang).',
      },
      {
        uci: 'h5h6',
        san: 'h6!',
        explanation: 'Pion h kini melenggang bebas menuju h8 tanpa bisa dikejar Raja Hitam (Raja di h2 tertahan terlalu jauh!).',
        arrows: [{ from: 'h6', to: 'h8', color: 'green' }],
      },
    ],
    drills: [
      {
        id: 'drill-pawn-breakthrough',
        title: 'Terobosan Pion 3 vs 3 di Sayap Menteri',
        prompt: 'Kedua Raja berada jauh di sisi kanan papan. Eksekusi terobosan pion 3 vs 3 di sayap menteri untuk menciptakan pion lolos tak terhentikan!',
        fen: '8/ppp5/8/PPP5/8/6k1/8/6K1 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['b5b6', 'a7b6', 'c5c6', 'b7c6', 'a5a6'],
        hint: 'Dorong pion tengah (b6!) terlebih dahulu. Setelah a7xb6, korbankan pion sisi yang berlawanan (c6!) agar pion a bisa lolos.',
        successExplanation:
          'Brilian! 1.b6! axb6 2.c6! bxc6 3.a6! (dan simetris jika 1...cxb6 2.a6!). Pola terobosan 3 vs 3 ini wajib melekat di naluri setiap pemain catur.',
        arrowsOnHint: [{ from: 'b5', to: 'b6', color: 'green' }],
      },
      {
        id: 'drill-pawn-blockade-iqp',
        title: 'Blokade Pion Terisolasi (IQP)',
        prompt: 'Hitam memiliki Pion Terisolasi di d5 (tidak ada pion c atau e untuk melindunginya). Terapkan prinsip Nimzowitsch: blokade petak tepat di depan pion terisolasi dengan Kuda!',
        fen: 'r2q1rk1/pp3ppp/2n2n2/3p4/8/2N2NP1/PP2PPBP/R2Q1RK1 w - - 0 12',
        playerColor: 'w',
        solutionUci: ['f3d4'],
        hint: 'Petak tepat di depan pion d5 adalah d4. Kuda di d4 menghentikan laju d5 dan tidak akan pernah bisa diusir oleh pion Hitam.',
        successExplanation:
          'Tepat! 1.Nd4! memblokade pion terisolasi d5 secara permanen. Setelah blokade mapan, Putih tinggal menumpuk serangan ke d5 dengan Rd1, Qb3, dan Bg2.',
        arrowsOnHint: [{ from: 'f3', to: 'd4', color: 'green' }],
      },
    ],
  },

  // =========================================================================
  // 4. ENDGAME MENUJU MAHIR (ENDGAME)
  // =========================================================================
  {
    id: 'endgame-opposition',
    category: 'endgame',
    level: 'Menengah',
    order: 10,
    title: 'Oposisi Raja & Petak Kunci (Key Squares)',
    subtitle: 'Fondasi mutlak semua endgame pion',
    estimatedMinutes: 9,
    summary:
      'Tanpa memahami Oposisi dan Petak Kunci, kamu akan sering membuang kemenangan mudah menjadi remis atau kalah pada posisi yang seharusnya remis. Aturan utamanya: di endgame Raja+Pion vs Raja, Raja harus berjalan DI DEPAN pion.',
    keyPrinciples: [
      'Oposisi Langsung terjadi saat kedua Raja berhadapan terpisah tepat 1 petak (misal e4 dan e6). Pihak yang TIDAK sedang melangkah memegang oposisi (menguntungkan).',
      'Aturan Petak Kunci: untuk pion di baris 2 sampai 4, petak kunci adalah 3 petak yang berjarak 2 baris di depannya. Jika Rajamu mencapai salah satu petak kunci, kamu MENANG paksa.',
      'Untuk pion di baris ke-5, petak kunci cukup 1 baris di depannya (3 petak di baris ke-6).',
      'Saat bertahan, selalu berdiri tepat di depan pion lawan dan ambil Oposisi Langsung begitu Raja lawan maju.',
    ],
    commonMistakes: [
      'Mendorong pion terlebih dahulu (misal e5+) alih-alih memajukan Raja ke baris ke-6 untuk merebut petak kunci.',
      'Mundur ke samping yang salah saat bertahan sehingga menyerahkan oposisi kepada lawan.',
    ],
    demoStartFen: '4k3/8/8/4K3/4P3/8/8/8 w - - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'e5d6',
        san: 'Kd6!',
        explanation: 'Putih langsung menginjak salah satu Petak Kunci (d6, e6, f6) di baris ke-6. Karena Raja di depan pion, kemenangan kini 100% pasti!',
        arrows: [{ from: 'e5', to: 'd6', color: 'green' }],
      },
      {
        uci: 'e8d8',
        san: 'Kd8',
        explanation: 'Hitam mencoba menghalangi dengan mengambil oposisi sementara.',
      },
      {
        uci: 'e4e5',
        san: 'e5',
        explanation: 'Sekarang Putih punya langkah tunggu dengan pion! Ini memaksa Hitam menyerahkan oposisi.',
        arrows: [{ from: 'e4', to: 'e5', color: 'green' }],
      },
      {
        uci: 'd8e8',
        san: 'Ke8',
        explanation: 'Hitam terpaksa mundur.',
      },
      {
        uci: 'd6e6',
        san: 'Ke6',
        explanation: 'Putih merebut oposisi di baris ke-6!',
      },
      {
        uci: 'e8f8',
        san: 'Kf8',
        explanation: 'Hitam terpaksa minggir ke kanan.',
      },
      {
        uci: 'e6d7',
        san: 'Kd7!',
        explanation: 'Raja Putih mengawal penuh jalur promosi e7-e8. Pion e5 kini bebas menjadi Menteri!',
        arrows: [{ from: 'e5', to: 'e8', color: 'amber' }],
      },
    ],
    drills: [
      {
        id: 'drill-endgame-keysquare',
        title: 'Kuasai Petak Kunci Baris ke-6',
        prompt: 'Jangan terburu-buru mendorong pion e5! Bawa Raja Putih ke petak kunci di baris ke-6 agar promosi pion terjamin.',
        fen: '5k2/8/8/4K3/4P3/8/8/8 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['e5f6', 'f8e8', 'e4e5'],
        acceptedFirstMovesUci: ['e5f6', 'e5d6'],
        hint: 'Raja Putih harus segera menginjak baris ke-6 (Kf6! mengambil oposisi langsung, atau Kd6!).',
        successExplanation:
          'Tepat! Dengan Kf6! (langsung menguasai petak kunci sekaligus oposisi) lalu e5, Putih mengawal petak promosi e8 tanpa bisa digagalkan.',
        arrowsOnHint: [{ from: 'e5', to: 'f6', color: 'green' }],
      },
      {
        id: 'drill-endgame-hold-opposition',
        title: 'Bertahan Remis dengan Oposisi Langsung',
        prompt: 'Kamu memegang Hitam dan kalah 1 pion. Putih baru saja memajukan Raja ke e4. Temukan satu-satunya langkah Raja Hitam yang menjaga oposisi dan menahan remis!',
        fen: '8/8/3k4/8/4K3/4P3/8/8 b - - 0 1',
        playerColor: 'b',
        solutionUci: ['d6e6'],
        hint: 'Berdirilah tepat berhadapan dengan Raja Putih dengan jarak 1 petak kosong di antara kalian (Oposisi Langsung).',
        successExplanation:
          'Sempurna! 1...Ke6! mengambil oposisi langsung. Setiap kali Raja Putih geser ke d4/f4, Hitam cukup ikut ke d6/f6 sehingga Putih tidak pernah bisa menembus petak kunci.',
        arrowsOnHint: [{ from: 'd6', to: 'e6', color: 'green' }],
      },
    ],
  },
  {
    id: 'endgame-rook-philidor',
    category: 'endgame',
    level: 'Lanjutan',
    order: 11,
    title: 'Posisi Philidor: Pertahanan Endgame Benteng',
    subtitle: 'Teknik wajib menahan remis saat kalah 1 pion di endgame Benteng',
    estimatedMinutes: 9,
    summary:
      'Endgame Benteng adalah endgame paling sering muncul dalam pertandingan kompetitif. Posisi Philidor (1777) mengajarkan metode sederhana dan 100% akurat untuk menahan remis melawan pion ekstra.',
    keyPrinciples: [
      'Langkah 1 (Pertahanan Pasif Aktif di Baris ke-6/ke-3): Tempatkan Bentengmu di baris ke-6 (atau baris ke-3 saat memegang Putih) untuk memblokir Raja lawan agar tidak pernah bisa maju ke depan pionnya.',
      'Tunggu dengan sabar di baris ke-6 selama lawan belum mendorong pionnya ke baris ke-6.',
      'Langkah 2 (Skak dari Belakang): Begitu pion lawan maju ke baris ke-6 (menghilangkan tempat berlindung Rajanya), segera turunkan Bentengmu ke baris paling belakang (baris 1/8) dan beri skak terus-menerus dari belakang!',
    ],
    commonMistakes: [
      'Menurunkan Benteng ke baris belakang terlalu dini SEBELUM pion lawan maju ke baris ke-6 (Raja lawan akan langsung berlindung di depan pion!).',
      'Membiarkan Benteng terjebak pasif di baris ke-8 tanpa memberi skak dari belakang.',
    ],
    demoStartFen: '4k3/R7/8/4PK2/8/8/8/1r6 b - - 0 1',
    demoOrientation: 'b',
    demoSteps: [
      {
        uci: 'b1b6',
        san: 'Rb6!',
        explanation: 'Langkah kunci Philidor #1: Benteng Hitam memotong baris ke-6! Raja Putih kini mustahil maju ke e6/f6/d6.',
        arrows: [{ from: 'b6', to: 'f6', color: 'green' }],
      },
      {
        uci: 'e5e6',
        san: 'e6',
        explanation: 'Karena Rajanya terblokir, satu-satunya usaha Putih untuk maju adalah mendorong pion ke e6.',
      },
      {
        uci: 'b6b1',
        san: 'Rb1!',
        explanation: 'Langkah kunci Philidor #2: Begitu pion mencapai baris ke-6, SEGERA tarik Benteng ke baris paling belakang (jarak jauh)!',
        arrows: [{ from: 'b6', to: 'b1', color: 'green' }],
      },
      {
        uci: 'f5f6',
        san: 'Kf6',
        explanation: 'Putih mengancam skakmat Ra8# atau promosi pion.',
      },
      {
        uci: 'b1f1',
        san: 'Rf1+',
        explanation: 'Skak tanpa henti dari belakang! Raja Putih tidak lagi punya tempat berlindung di depan pion e6. Posisi ini remis paksa.',
        arrows: [{ from: 'f1', to: 'f6', color: 'blue' }],
      },
    ],
    drills: [
      {
        id: 'drill-philidor-barrier',
        title: 'Philidor Tahap 1: Tembok Baris ke-6',
        prompt: 'Hitam kalah 1 pion. Cegah Raja Putih menembus ke baris ke-6 menggunakan langkah kunci pertama Posisi Philidor!',
        fen: '4k3/R7/8/4PK2/8/8/8/2r5 b - - 0 1',
        playerColor: 'b',
        solutionUci: ['c1c6'],
        hint: 'Pindahkan Benteng Hitam ke baris ke-6 untuk membuat tembok pembatas bagi Raja Putih.',
        successExplanation:
          'Akurat! 1...Rc6! melarang Raja Putih menginjak baris ke-6. Putih tidak punya cara menang selain mendorong e6.',
        arrowsOnHint: [{ from: 'c1', to: 'c6', color: 'green' }],
      },
      {
        id: 'drill-philidor-backrank',
        title: 'Philidor Tahap 2: Turun ke Baris ke-1',
        prompt: 'Putih baru saja mendorong pionnya ke e6. Kini Raja Putih tidak lagi punya tameng di depan pion! Eksekusi tahap kedua Philidor.',
        fen: '4k3/R7/2r1P3/5K2/8/8/8/8 b - - 0 2',
        playerColor: 'b',
        solutionUci: ['c6c1', 'f5f6', 'c1f1'],
        hint: 'Tarik Benteng sejauh mungkin ke baris ke-1 (Rc1!) agar siap melancarkan hujan skak dari belakang.',
        successExplanation:
          'Brilian! 1...Rc1! 2.Kf6 Rf1+! mengunci remis dengan skak beruntun dari jarak jauh. Jika Raja mendekati Benteng, kamu tinggal mengincar pion e6.',
        arrowsOnHint: [{ from: 'c6', to: 'c1', color: 'green' }],
      },
    ],
  },
  {
    id: 'endgame-rook-lucena',
    category: 'endgame',
    level: 'Mahir',
    order: 12,
    title: 'Posisi Lucena: Teknik "Membangun Jembatan"',
    subtitle: 'Teknik kemenangan tertinggi di endgame Benteng (Building a Bridge)',
    estimatedMinutes: 10,
    summary:
      'Jika Philidor adalah seni bertahan, maka Posisi Lucena adalah seni MENANG saat pionmu sudah mencapai baris ke-7 dengan Raja berada tepat di depannya dan Raja lawan terpotong minimal 1 kolom. Kunci kemenangannya adalah membangun "jembatan" dengan Benteng di baris ke-4.',
    keyPrinciples: [
      'Syarat Lucena: pion di baris ke-7 (bukan pion pinggir a/h), Rajamu di petak promosi, dan Raja lawan terpotong dari pion.',
      'Langkah 1: Usir Raja lawan satu kolom lebih jauh lagi dengan skak Benteng (misal Rf1+ atau Re1+).',
      'Langkah 2 ("Membangun Jembatan"): Pindahkan Bentengmu ke baris ke-4 (misal Rf4!). Tujuannya bukan menyerang sekarang, melainkan siap memblokir skak vertikal Benteng lawan ketika Rajamu keluar dari e8.',
      'Langkah 3: Keluarkan Raja melalui sisi yang aman (Kd7-c6-c5 atau Kf7-g6-g5) lalu tutup skak terakhir dengan Benteng di baris ke-4.',
    ],
    commonMistakes: [
      'Langsung mengeluarkan Raja tanpa membangun jembatan di baris ke-4, sehingga lawan bebas memberi skak vertikal tanpa henti.',
      'Menempatkan Benteng jembatan di baris ke-5 (terlalu tinggi: Raja lawan bisa langsung menyerang Benteng!) atau baris ke-3 (terlalu rendah).',
    ],
    demoStartFen: '3K4/3P1k2/8/8/8/8/4r3/2R5 w - - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'c1f1',
        san: 'Rf1+!',
        explanation: 'Langkah Lucena #1: Dorong Raja Hitam menjauh satu kolom lagi dari pion d7!',
        arrows: [{ from: 'c1', to: 'f1', color: 'green' }],
      },
      {
        uci: 'f7g7',
        san: 'Kg7',
        explanation: 'Raja Hitam terpaksa menjauh ke file-g (ke e6 tidak mungkin karena d7/Kd8).',
      },
      {
        uci: 'f1f4',
        san: 'Rf4!!',
        explanation: 'Membangun Jembatan di baris ke-4! Baris ke-4 adalah ketinggian sempurna: jauh dari jangkauan Raja Hitam namun cukup tinggi untuk melindungi Raja Putih nanti.',
        arrows: [{ from: 'f1', to: 'f4', color: 'green' }],
      },
      {
        uci: 'e2d2',
        san: 'Rd2',
        explanation: 'Hitam bersiap memberi skak dari belakang begitu Raja Putih keluar.',
      },
      {
        uci: 'd8c7',
        san: 'Kc7',
        explanation: 'Raja Putih keluar untuk membuka petak promosi d8.',
      },
      {
        uci: 'd2c2',
        san: 'Rc2+',
        explanation: 'Hitam melancarkan skak vertikal.',
      },
      {
        uci: 'c7d6',
        san: 'Kd6',
        explanation: 'Raja Putih turun mendekati jembatan baris ke-4.',
      },
      {
        uci: 'c2d2',
        san: 'Rd2+',
        explanation: 'Skak lagi dari belakang.',
      },
      {
        uci: 'd6c5',
        san: 'Kc5',
        explanation: 'Satu langkah lagi mencapai perisai jembatan!',
      },
      {
        uci: 'd2c2',
        san: 'Rc2+',
        explanation: 'Skak terakhir yang bisa diberikan Hitam.',
      },
      {
        uci: 'f4c4',
        san: 'Rc4!',
        explanation: 'Jembatan selesai! Benteng c4 menutup skak sekaligus memaksa pertukaran Benteng. Pion d7 dijamin promosi menjadi Menteri!',
        arrows: [
          { from: 'f4', to: 'c4', color: 'green' },
          { from: 'd7', to: 'd8', color: 'amber' },
        ],
      },
    ],
    drills: [
      {
        id: 'drill-lucena-bridge',
        title: 'Lucena: Bangun Jembatan di Baris ke-4',
        prompt: 'Raja Hitam sudah terdorong jauh ke g7. Sebelum mengeluarkan Raja Putih dari d8, siapkan langkah ikonik "Membangun Jembatan" dengan Benteng!',
        fen: '3K4/3P2k1/8/8/8/8/4r3/5R2 w - - 0 2',
        playerColor: 'w',
        solutionUci: ['f1f4'],
        hint: 'Angkat Benteng ke baris ke-4 agar nantinya dapat menutup skak vertikal Benteng Hitam di kolom c/d.',
        successExplanation:
          'Level Master! 1.Rf4!! membangun jembatan sempurna di baris ke-4. Setelah Kc7-d6-c5, Benteng tinggal menutup di c4.',
        arrowsOnHint: [{ from: 'f1', to: 'f4', color: 'green' }],
      },
      {
        id: 'drill-lucena-close',
        title: 'Lucena: Tutup Jembatan & Promosi',
        prompt: 'Raja Putih sudah turun ke c5 dan Hitam baru saja memberi skak Rc2+. Selesaikan teknik Lucena untuk mengamankan promosi d8=Q!',
        fen: '8/3P2k1/8/2K5/5R2/8/2r5/8 w - - 0 6',
        playerColor: 'w',
        solutionUci: ['f4c4'],
        hint: 'Gunakan Benteng jembatanmu di baris ke-4 untuk memblokir skak di kolom-c!',
        successExplanation:
          'Sempurna! 1.Rc4! mengakhiri seluruh skak Hitam. Jika Hitam menukar Benteng, Rxc4 Kxc4 dan pion d7 melenggang bebas ke d8=Q.',
        arrowsOnHint: [{ from: 'f4', to: 'c4', color: 'green' }],
      },
    ],
  },
  {
    id: 'opening-ruy-lopez',
    category: 'opening',
    level: 'Menengah',
    order: 13,
    title: 'Pembukaan Spanyol (Ruy Lopez)',
    subtitle: 'Tekanan posisional jangka panjang terhadap pusat e5 dan jebakan klasiknya',
    estimatedMinutes: 8,
    summary:
      'Ruy Lopez (1.e4 e5 2.Nf3 Nc6 3.Bb5) adalah pembukaan 1.e4 paling prestisius sepanjang sejarah kejuaraan dunia. Putih tidak langsung memenangkan pion e5 dengan Bb5, melainkan membangun tekanan strategis panjang di pusat dan sayap raja.',
    keyPrinciples: [
      '3.Bb5 bukan ancaman langsung memakan e5: setelah 4.Bxc6 dxc6 5.Nxe5?, Hitam langsung merebut balik dengan 5...Qd4!.',
      'Setelah 3...a6 4.Ba4 Nf6 5.O-O Be7 6.Re1 b5 7.Bb3, Putih menyiapkan c3 dan d4 untuk membangun pusat pion ideal.',
      'Hitam harus mewaspadai manuver Kuda Putih Nb1-d2-f1-g3/e3 dan selalu menjaga struktur e5 atau mencari serangan balik di pusat dengan d5.',
    ],
    commonMistakes: [
      'Memakan 4.Bxc6 dxc6 lalu serakah mengambil 5.Nxe5?? tanpa melihat garpu Menteri 5...Qd4!.',
      'Membiarkan Gajah b3 terjebak oleh rantai pion Hitam ...b5 dan ...c5-c4 (Noah\'s Ark Trap).',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      { uci: 'e2e4', san: 'e4', explanation: 'Putih merebut pusat.' },
      { uci: 'e7e5', san: 'e5', explanation: 'Hitam membalas simetris.' },
      { uci: 'g1f3', san: 'Nf3', explanation: 'Menyerang e5 sambil mengembangkan Kuda.' },
      { uci: 'b8c6', san: 'Nc6', explanation: 'Melindungi pion e5.' },
      {
        uci: 'f1b5',
        san: 'Bb5',
        explanation: 'Ruy Lopez! Gajah menekan penjaga pusat c6 untuk menciptakan tekanan jangka panjang.',
        arrows: [{ from: 'b5', to: 'c6', color: 'green' }],
      },
      { uci: 'a7a6', san: 'a6', explanation: 'Pertahanan Morphy: Hitam segera mempertanyakan niat Gajah Putih.' },
      { uci: 'b5a4', san: 'Ba4', explanation: 'Putih mempertahankan Gajah Spanyol yang berharga sambil menjaga tekanan.' },
      { uci: 'g8f6', san: 'Nf6', explanation: 'Pengembangan alami sambil menekan e4.' },
      { uci: 'e1g1', san: 'O-O', explanation: 'Putih segera rokade; pion e4 dilindungi secara taktis oleh Re1.' },
      { uci: 'f8e7', san: 'Be7', explanation: 'Hitam menutup file-e dan bersiap rokade.' },
      { uci: 'f1e1', san: 'Re1', explanation: 'Kini e4 terlindungi kokoh sehingga Bxc6 diikuti Nxe5 benar-benar menjadi ancaman.' },
      { uci: 'b7b5', san: 'b5', explanation: 'Hitam mengusir Gajah agar bebas mengawal e5.' },
      { uci: 'a4b3', san: 'Bb3', explanation: 'Gajah mendarat di diagonal klasik a2-g8.' },
      { uci: 'd7d6', san: 'd6', explanation: 'Memperkokoh pion pusat e5.' },
      {
        uci: 'c2c3',
        san: 'c3',
        explanation: 'Menyiapkan dorongan pusat d4 sekaligus memberi ruang mundur c2 untuk Gajah b3.',
        arrows: [{ from: 'c3', to: 'd4', color: 'amber' }],
      },
      { uci: 'e8g8', san: 'O-O', explanation: 'Posisi klasik Ruy Lopez Tertutup siap memasuki manuver middlegame.' },
    ],
    drills: [
      {
        id: 'drill-ruylopez-exchange-fork',
        title: 'Menghukum 5.Nxe5? di Variasi Pertukaran',
        prompt: 'Putih menukar 4.Bxc6 dxc6 lalu serakah mengambil pion 5.Nxe5?. Temukan taktik garpu Menteri Hitam untuk merebut kembali pion dengan keuntungan tempo!',
        fen: 'r1bqkbnr/1pp2ppp/p1p5/4N3/4P3/8/PPPP1PPP/RNBQK2R b KQkq - 0 5',
        playerColor: 'b',
        solutionUci: ['d8d4', 'e5f3', 'd4e4'],
        hint: 'Cari petak pusat bagi Menteri Hitam yang menyerang Kuda e5 sekaligus pion e4 secara bersamaan.',
        successExplanation:
          'Tepat! 5...Qd4! melakukan serangan ganda ke Kuda e5 dan pion e4. Setelah 6.Nf3 Qxe4+, Hitam merebut balik pion dengan skak dan unggul sepasang Gajah.',
        arrowsOnHint: [
          { from: 'd8', to: 'd4', color: 'green' },
          { from: 'd4', to: 'e5', color: 'red' },
        ],
      },
      {
        id: 'drill-ruylopez-noahs-ark',
        title: 'Jebakan Bahtera Nuh (Noah\'s Ark Trap)',
        prompt: 'Putih lupa menyediakan petak mundur c2 bagi Gajah b3. Tutup perangkap pion Hitam untuk menangkap Gajah Putih!',
        fen: 'r2qkbnr/3b1ppp/p2p4/1ppQ4/4P3/1B6/PPP2PPP/RNB1K2R b KQkq - 3 11',
        playerColor: 'b',
        solutionUci: ['c5c4'],
        hint: 'Dorong pion c5 untuk memotong jalur mundur Gajah b3 secara permanen.',
        successExplanation:
          'Klasik! 11...c4! mengurung Gajah b3 tanpa jalan keluar. Inilah alasan pemain Ruy Lopez selalu bermain c3 untuk membuka pelarian Bc2.',
        arrowsOnHint: [{ from: 'c5', to: 'c4', color: 'green' }],
      },
    ],
  },
  {
    id: 'opening-sicilian',
    category: 'opening',
    level: 'Menengah',
    order: 14,
    title: 'Pertahanan Sisilia: Asimetri & Serangan Balik',
    subtitle: 'Memahami kekuatan file-c semi-terbuka dan mayoritas pion pusat',
    estimatedMinutes: 8,
    summary:
      'Pertahanan Sisilia (1.e4 c5) adalah senjata utama pemain yang ingin menang menggunakan buah Hitam. Hitam dengan sengaja menciptakan posisi asimetris: menukar pion sayap c5 dengan pion pusat d4 Putih demi kontrol pusat jangka panjang.',
    keyPrinciples: [
      'Saat Putih mendorong d4 di Sisilia Terbuka, Hitam hampir selalu memakan cxd4 agar memiliki 2 pion pusat (d & e) melawan 1 pion pusat Putih (e).',
      'File-c yang terbuka untuk Hitam menjadi jalur serangan balik utama memakai Benteng Rc8 dan Menteri Qc7/Qa5.',
      'Di Variasi Najdorf (5...a6), langkah kecil a6 mencegah Kuda/Gajah Putih masuk ke b5 sekaligus menyiapkan ekspansi sayap menteri b5.',
    ],
    commonMistakes: [
      'Membiarkan Putih menukar atau menguasai petak d5 secara gratis tanpa tekanan balik di pusat.',
      'Terlalu lambat mengembangkan perwira sehingga kalah oleh serangan cepat Putih di sayap raja.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'b',
    demoSteps: [
      { uci: 'e2e4', san: 'e4', explanation: 'Putih membuka pusat.' },
      {
        uci: 'c7c5',
        san: 'c5',
        explanation: 'Pertahanan Sisilia: Hitam langsung mengawal d4 dari sayap untuk menciptakan pertarungan asimetris.',
        arrows: [{ from: 'c5', to: 'd4', color: 'green' }],
      },
      { uci: 'g1f3', san: 'Nf3', explanation: 'Menyiapkan dorongan d4.' },
      { uci: 'd7d6', san: 'd6', explanation: 'Mengontrol e5 dan membuka diagonal Gajah c8.' },
      { uci: 'd2d4', san: 'd4', explanation: 'Sisilia Terbuka: Putih membuka ruang demi keunggulan perkembangan.' },
      {
        uci: 'c5d4',
        san: 'cxd4',
        explanation: 'Tukar strategis inti Sisilia: pion sayap ditukar pion pusat, sekaligus membuka file-c bagi Hitam.',
      },
      { uci: 'f3d4', san: 'Nxd4', explanation: 'Putih merebut balik dengan Kuda yang aktif di tengah.' },
      { uci: 'g8f6', san: 'Nf6', explanation: 'Pengembangan Kuda sekaligus menekan pion e4 dengan tempo.' },
      { uci: 'b1c3', san: 'Nc3', explanation: 'Putih melindungi e4.' },
      {
        uci: 'a7a6',
        san: 'a6!',
        explanation: 'Variasi Najdorf! Mencegah Bb5/Nb5 dan menyiapkan ekspansi b5 atau dorongan pusat e5.',
        arrows: [{ from: 'a6', to: 'b5', color: 'green' }],
      },
      { uci: 'c1e3', san: 'Be3', explanation: 'Serangan Inggris: Putih menyiapkan f3, Qd2, dan rokade panjang.' },
      {
        uci: 'e7e5',
        san: 'e5!',
        explanation: 'Hitam langsung mengusir Kuda d4 dan merebut ruang pusat aktif.',
        arrows: [{ from: 'e5', to: 'd4', color: 'amber' }],
      },
    ],
    drills: [
      {
        id: 'drill-sicilian-cxd4',
        title: 'Eksekusi Pertukaran Inti Sisilia',
        prompt: 'Putih baru saja mendorong 3.d4 di Sisilia Terbuka. Ambil langkah yang memberi Hitam file-c semi-terbuka dan mayoritas pion pusat!',
        fen: 'rnbqkbnr/pp2pppp/3p4/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq d3 0 3',
        playerColor: 'b',
        solutionUci: ['c5d4'],
        hint: 'Tukarkan pion sayap c5 milikmu dengan pion pusat d4 milik Putih.',
        successExplanation:
          'Benar! 3...cxd4 adalah fondasi Sisilia Terbuka: kamu menyingkirkan pion pusat d4 Putih dan membuka jalan bagi Benteng di kolom c.',
        arrowsOnHint: [{ from: 'c5', to: 'd4', color: 'green' }],
      },
      {
        id: 'drill-sicilian-qa5-fork',
        title: 'Taktik Khas Sisilia: Garpu Menteri Qa5+',
        prompt: 'Diagonal a5-e1 terbuka karena pion c2 Putih sudah hilang, sementara Gajah g5 tidak terlindungi. Hukum Putih dengan taktik khas Menteri Sisilia!',
        fen: 'r1bqkb1r/pp3ppp/2nppn2/6B1/4P3/5N2/PP3PPP/RN1QKB1R b KQkq - 0 7',
        playerColor: 'b',
        solutionUci: ['d8a5', 'b1c3', 'a5g5'],
        hint: 'Menteri Hitam dapat memberi skak dari petak a5 sambil langsung mengincar Gajah g5 di baris ke-5!',
        successExplanation:
          'Tajam! 7...Qa5+! adalah motif taktis super sering muncul di Sisilia karena pion c2 sudah bertukar. Setelah 8.Nc3 Qxg5, Hitam unggul satu Gajah penuh.',
        arrowsOnHint: [
          { from: 'd8', to: 'a5', color: 'green' },
          { from: 'a5', to: 'g5', color: 'red' },
        ],
      },
    ],
  },
  {
    id: 'opening-french-carokann',
    category: 'opening',
    level: 'Menengah',
    order: 15,
    title: 'Pertahanan Prancis & Caro-Kann: Rantai Pion',
    subtitle: 'Seni menyerang pangkal rantai pion dan menghindari Gajah buruk',
    estimatedMinutes: 8,
    summary:
      'Prancis (1.e4 e6) dan Caro-Kann (1.e4 c6) sama-sama menyiapkan 2...d5 yang kokoh. Perbedaan kunci keduanya mengajarkan salah satu prinsip strategis terpenting: cara menangani rantai pion dan Gajah petak terang.',
    keyPrinciples: [
      'Di Prancis Variasi Maju (3.e5), rantai pion Putih (d4-e5) harus SEGERA digempur di pangkalnya (d4) dengan 3...c5! diikuti Nc6 dan Qb6.',
      'Kelemahan bawaan Pertahanan Prancis adalah Gajah c8 yang terkurung oleh pion e6. Di Caro-Kann (1...c6), Hitam sengaja mengeluarkan Gajah ke f5 SEBELUM mendorong e6 agar terhindar dari Gajah buruk.',
      'Jangan pernah membiarkan lawan mengunci ruang di pusat tanpa melakukan serangan balik pion (pawn break) c5 atau f6.',
    ],
    commonMistakes: [
      'Bermain pasif di Prancis Advance tanpa segera mendorong ...c5.',
      'Di Caro-Kann Advance (3.e5), malah bermain 3...e6? sebelum 3...Bf5 sehingga berubah menjadi Pertahanan Prancis versi lebih lambat 1 tempo.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'b',
    demoSteps: [
      { uci: 'e2e4', san: 'e4', explanation: 'Putih mengambil ruang pusat.' },
      { uci: 'e7e6', san: 'e6', explanation: 'Pertahanan Prancis: menyiapkan d5 yang didukung penuh oleh pion.' },
      { uci: 'd2d4', san: 'd4', explanation: 'Putih membangun pusat dua pion.' },
      { uci: 'd7d5', san: 'd5', explanation: 'Hitam langsung menantang e4.' },
      {
        uci: 'e4e5',
        san: 'e5',
        explanation: 'Variasi Maju (Advance): Putih mengambil ruang dan membentuk rantai pion d4-e5.',
        arrows: [{ from: 'd4', to: 'e5', color: 'amber' }],
      },
      {
        uci: 'c7c5',
        san: 'c5!',
        explanation: 'Prinsip Nimzowitsch: gempur PANGKAL rantai pion (d4), bukan ujungnya!',
        arrows: [{ from: 'c5', to: 'd4', color: 'green' }],
      },
      { uci: 'c2c3', san: 'c3', explanation: 'Putih memperkuat pangkal d4.' },
      { uci: 'b8c6', san: 'Nc6', explanation: 'Hitam menambah penyerang kedua terhadap d4.' },
      { uci: 'g1f3', san: 'Nf3', explanation: 'Putih menambah pembela d4.' },
      {
        uci: 'd8b6',
        san: 'Qb6!',
        explanation: 'Tekanan maksimal ke d4 sekaligus b2! Inilah koordinasi klasik Hitam di Pertahanan Prancis.',
        arrows: [{ from: 'b6', to: 'd4', color: 'green' }],
      },
    ],
    drills: [
      {
        id: 'drill-french-c5-break',
        title: 'Gempur Pangkal Rantai Pion Prancis',
        prompt: 'Putih baru saja mendorong 3.e5 di Pertahanan Prancis. Terapkan prinsip serangan rantai pion untuk langsung menekan titik d4!',
        fen: 'rnbqkbnr/ppp2ppp/4p3/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq - 0 3',
        playerColor: 'b',
        solutionUci: ['c7c5'],
        hint: 'Pangkal rantai pion Putih ada di d4. Serang dengan pion c!',
        successExplanation:
          'Akurat! 3...c5! wajib dimainkan segera agar pusat Putih tidak sempat mapan dan ruang gerak Hitam tetap hidup.',
        arrowsOnHint: [{ from: 'c7', to: 'c5', color: 'green' }],
      },
      {
        id: 'drill-carokann-bf5',
        title: 'Bebaskan Gajah di Caro-Kann Advance',
        prompt: 'Di Caro-Kann Variasi Maju (3.e5), jangan kurung Gajah petak terangmu dengan 3...e6!. Temukan langkah pengembangan akurat Hitam!',
        fen: 'rnbqkbnr/pp2pppp/2p5/3pP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq - 0 3',
        playerColor: 'b',
        solutionUci: ['c8f5'],
        hint: 'Keluarkan Gajah c8 ke luar rantai pion (petak aktif f5) sebelum menutup diagonalnya dengan e6.',
        successExplanation:
          'Sempurna! 3...Bf5! adalah alasan utama banyak pemain memilih Caro-Kann: Gajah aktif di luar rantai pion sebelum Hitam melanjutkan e6 dan c5.',
        arrowsOnHint: [{ from: 'c8', to: 'f5', color: 'green' }],
      },
    ],
  },
  {
    id: 'opening-london-kid',
    category: 'opening',
    level: 'Lanjutan',
    order: 16,
    title: 'Sistem London & Pertahanan India Raja (KID)',
    subtitle: 'Memahami pembukaan berbasis sistem kokoh vs serangan sayap berlawanan',
    estimatedMinutes: 9,
    summary:
      'Dua filosofi modern 1.d4 yang kontras: Sistem London membangun piramida pion c3-d4-e3 yang super stabil untuk Putih, sementara Pertahanan India Raja (KID) membiarkan Putih menguasai pusat lalu melancarkan badai serangan balik eksplosif di sayap raja.',
    keyPrinciples: [
      'Di Sistem London, selesaikan piramida pion c3-d4-e3 dan kembangkan Bf4 sebelum e3 agar Gajah tidak terkurung, dengan petak mundur h2 bila diserang.',
      'Di Pertahanan India Raja (KID), jangan panik melihat pusat besar Putih (c4-d4-e4): setelah rokade, hantam pusat itu dengan ...e5! atau ...c5!.',
      'Ketika pusat terkunci setelah d5 di KID, arah rantai pion menentukan tempat menyerang: Putih menyerang sayap menteri (c5), Hitam melancarkan badai pion sayap raja (f5-f4-g5).',
    ],
    commonMistakes: [
      'Di Sistem London, bermain autopiloting tanpa melihat ancaman taktis ...Qb6 ke pion b2.',
      'Di KID, bermain pasif tanpa segera menyiapkan dorongan ...e5 lalu ...f5.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'b',
    demoSteps: [
      { uci: 'd2d4', san: 'd4', explanation: 'Putih membuka pion menteri.' },
      { uci: 'g8f6', san: 'Nf6', explanation: 'Hitam menahan e4 secara fleksibel.' },
      { uci: 'c2c4', san: 'c4', explanation: 'Putih memperluas kendali pusat.' },
      { uci: 'g7g6', san: 'g6', explanation: 'Pertahanan India Raja: menyiapkan fianchetto Gajah di diagonal panjang.' },
      { uci: 'b1c3', san: 'Nc3', explanation: 'Menyiapkan e4.' },
      { uci: 'f8g7', san: 'Bg7', explanation: 'Gajah monster di g7 siap menembak diagonal h8-a1.' },
      { uci: 'e2e4', san: 'e4', explanation: 'Putih mendirikan pusat pion raksasa.' },
      { uci: 'd7d6', san: 'd6', explanation: 'Mencegah e5 dan menyiapkan e5 milik Hitam.' },
      { uci: 'g1f3', san: 'Nf3', explanation: 'Pengembangan klasik.' },
      { uci: 'e8g8', san: 'O-O', explanation: 'Raja Hitam aman sebelum bentrokan pusat dimulai.' },
      { uci: 'f1e2', san: 'Be2', explanation: 'Putih bersiap rokade.' },
      {
        uci: 'e7e5',
        san: 'e5!',
        explanation: 'Hantaman pusat inti KID! Hitam langsung menantang dominasi Putih.',
        arrows: [{ from: 'e5', to: 'd4', color: 'green' }],
      },
      { uci: 'e1g1', san: 'O-O', explanation: 'Putih mengamankan Raja.' },
      { uci: 'b8c6', san: 'Nc6', explanation: 'Menambah tekanan ke d4 agar Putih terdorong mengunci pusat dengan d5.' },
      {
        uci: 'd4d5',
        san: 'd5',
        explanation: 'Pusat terkunci! Kini rencana kedua pihak jelas: Putih menyerang sayap menteri (b4-c5), Hitam menyerang sayap raja (f5).',
      },
      {
        uci: 'c6e7',
        san: 'Ne7',
        explanation: 'Kuda mundur menuju sayap raja sekaligus membuka jalur untuk rencana f5-f4 khas KID.',
        arrows: [{ from: 'f7', to: 'f5', color: 'red' }],
      },
    ],
    drills: [
      {
        id: 'drill-london-pyramid',
        title: 'Kokohkan Piramida Sistem London',
        prompt: 'Hitam menantang pion d4 dengan 3...c5. Selesaikan struktur piramida pion Sistem London agar pusat d4 tetap kokoh dan diagonal Menteri tetap aman!',
        fen: 'rnbqkb1r/pp2pppp/5n2/2pp4/3P1B2/4P3/PPP2PPP/RN1QKBNR w KQkq c6 0 4',
        playerColor: 'w',
        solutionUci: ['c2c3'],
        hint: 'Dukung d4 dengan pion c agar jika cxd4, kamu bisa membalas exd4 sambil mempertahankan piramida kokoh.',
        successExplanation:
          'Tepat! 4.c3! melengkapi segitiga pion c3-d4-e3 khas Sistem London yang sangat sulit ditembus dan siap dilanjutkan dengan Nd2 dan Ngf3.',
        arrowsOnHint: [{ from: 'c2', to: 'c3', color: 'green' }],
      },
      {
        id: 'drill-kid-center-strike',
        title: 'Serangan Balik Pusat di India Raja',
        prompt: 'Raja Hitam sudah rokade dan Gajah g7 aktif. Kini saatnya melancarkan serangan balik pion inti KID terhadap pusat besar Putih!',
        fen: 'rnbq1rk1/ppp1ppbp/3p1np1/8/2PPP3/2N2N2/PP2BPPP/R1BQK2R b KQ - 3 6',
        playerColor: 'b',
        solutionUci: ['e7e5'],
        acceptedFirstMovesUci: ['e7e5', 'c7c5'],
        hint: 'Dorong pion e5! (atau c5!) untuk langsung menantang pion pusat d4 Putih.',
        successExplanation:
          'Mantap! 6...e5! adalah jalur utama KID untuk menghantam pusat Putih dan membuka skenario serangan sayap raja f5 setelah d5.',
        arrowsOnHint: [{ from: 'e7', to: 'e5', color: 'green' }],
      },
    ],
  },

  // =========================================================================
  // 5. KURASI EBOOK LANJUTAN: TAKTIK, STRATEGI MIDDLEGAME & ENDGAME
  // =========================================================================
  {
    id: 'tactics-discovered-deflection',
    category: 'tactics',
    level: 'Menengah',
    order: 17,
    title: 'Serangan Terbuka, Skak Ganda & Pengalihan',
    subtitle: 'Discovered Attack, Double Check, Deflection, dan beban ganda penjaga',
    estimatedMinutes: 8,
    summary:
      'Setelah menguasai garpu dan paku, lonjakan terbesar pemain kelas 1200 sampai 1800 datang dari taktik dua lapis: membuka jalur buah di belakang (Discovered Attack), memaksa Raja lewat Skak Ganda, serta mengalihkan perwira yang memikul dua tugas pertahanan sekaligus (Overloaded Defender).',
    keyPrinciples: [
      'Pada Serangan Terbuka (Discovered Attack), buah di depan bisa bergerak bebas mengancam target besar atau memberi skak sementara buah di belakang menyambar target kedua.',
      'Skak Ganda (Double Check) adalah senjata paling memaksa di catur: lawan tidak bisa memblokir maupun memakan dua penyerang sekaligus, sehingga Raja WAJIB bergerak.',
      'Pengalihan (Deflection) bekerja ketika satu perwira lawan bertugas menjaga dua titik vital sekaligus (misalnya menjaga perwira lain sekaligus menahan skakmat baris belakang).',
      'Hancurkan Penjaga (Removing the Guard): identifikasi dulu buah mana yang menjaga targetmu, lalu serang atau alihkan penjaga itu sebelum menyambar target utama.',
    ],
    commonMistakes: [
      'Melihat kemungkinan Discovered Attack tetapi lupa memeriksa apakah buah depan dapat menciptakan ancaman lebih mematikan dengan skak.',
      'Mengabaikan kondisi perwira sendiri yang merangkap dua tugas pertahanan sehingga rentan terhadap pengalihan.',
    ],
    demoStartFen: 'r1b1kb1r/ppp2ppp/1n6/8/7Q/8/PPPB1PPP/1K1R3R w kq - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'h4d8',
        san: 'Qd8+!',
        explanation:
          'Pengorbanan umpan (Decoy) klasik ala Réti! Menteri menarik Raja Hitam tepat ke garis Benteng d1 yang masih tersembunyi di belakang Gajah d2.',
        arrows: [
          { from: 'h4', to: 'd8', color: 'green' },
          { from: 'd1', to: 'd8', color: 'amber' },
        ],
      },
      {
        uci: 'e8d8',
        san: 'Kxd8',
        explanation:
          'Paksa! Raja Hitam harus menerima Menteri karena tidak ada petak aman lain.',
      },
      {
        uci: 'd2g5',
        san: 'Bg5+!!',
        explanation:
          'SKAK GANDA (Double Check)! Gajah d2 melompat memberi skak sekaligus membuka tembakan Benteng d1. Hitam tidak bisa memakan Gajah maupun menutup garis.',
        arrows: [
          { from: 'g5', to: 'd8', color: 'red' },
          { from: 'd1', to: 'd8', color: 'red' },
        ],
      },
      {
        uci: 'd8e8',
        san: 'Ke8',
        explanation:
          'Satu-satunya langkah legal bagi Raja Hitam karena petak c7 dihuni pion dan petak e7 dikuasai Gajah g5.',
      },
      {
        uci: 'd1d8',
        san: 'Rd8#',
        explanation:
          'Skakmat! Benteng d8 dilindungi Gajah g5 sementara Raja Hitam terkurung sempurna.',
        arrows: [{ from: 'g5', to: 'd8', color: 'green' }],
      },
    ],
    drills: [
      {
        id: 'drill-tactics-discovered-queen',
        title: 'Skak Terbuka Membuka Tembakan Menteri',
        prompt:
          'Baterai Menteri d2 + Benteng d1 milik Putih mengincar Menteri Hitam di d5, namun terhalang Gajah d3 sendiri. Pindahkan Gajah dengan tempo skak untuk memenangkan materi besar!',
        fen: '2br2k1/ppp2ppp/2n5/3q4/8/3B1N2/PPPQ1PPP/3R2K1 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['d3h7', 'g8h7', 'd2d5', 'd8d5', 'd1d5'],
        hint: 'Gajah d3 bisa langsung menghantam h7 dengan skak, membuka serangan baterai Qd2+Rd1 terhadap Menteri d5.',
        successExplanation:
          'Tepat! 1.Bxh7+! Kxh7 2.Qxd5 Rxd5 3.Rxd5 membuat Putih unggul kualitas Benteng plus satu pion bersih karena baterai file-d terbuka dengan tempo skak.',
        arrowsOnHint: [
          { from: 'd3', to: 'h7', color: 'green' },
          { from: 'd2', to: 'd5', color: 'amber' },
        ],
      },
      {
        id: 'drill-tactics-deflection-mate',
        title: 'Hukum Penjaga yang Terlalu Terbebani',
        prompt:
          'Benteng Hitam di d8 memikul dua tugas sekaligus: menjaga Menteri d5 dan menjaga skakmat baris belakang di e8. Alihkan tugasnya sekarang!',
        fen: '3r2k1/pp3ppp/8/n2q4/8/1B6/PP2QPPP/2R3K1 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['b3d5', 'd8d5', 'e2e8'],
        hint: 'Ambil Menteri d5 dengan Gajah. Jika Benteng d8 memakan balik, baris ke-8 langsung terbuka lebar untuk skakmat.',
        successExplanation:
          'Akurat! 1.Bxd5! mengeksploitasi Benteng d8 yang terlalu terbebani. Setelah 1...Rxd5, baris belakang kosong dan 2.Qe8# mengakhiri partai seketika.',
        arrowsOnHint: [
          { from: 'b3', to: 'd5', color: 'green' },
          { from: 'e2', to: 'e8', color: 'red' },
        ],
      },
    ],
  },
  {
    id: 'tactics-zwischenzug-defense',
    category: 'tactics',
    level: 'Lanjutan',
    order: 18,
    title: 'Langkah Antara (Zwischenzug) & Taktik Bertahan',
    subtitle: 'Memecah pertukaran otomatis serta menyelamatkan posisi kritis dengan pat',
    estimatedMinutes: 8,
    summary:
      'Banyak blunder terjadi karena pemain memakan kembali secara refleks tanpa memeriksa apakah ada langkah antara (Zwischenzug) yang lebih kuat. Sebaliknya, ketika berada di posisi kalah materi, senjata bertahan seperti skak abadi dan pengorbanan pat (Stalemate) sering menyelamatkan setengah poin.',
    keyPrinciples: [
      'Zwischenzug (In-Between Move): sebelum membalas tangkapan lawan secara otomatis, selalu periksa apakah kamu bisa menyisipkan skak atau ancaman skakmat terlebih dahulu.',
      'Urutan langkah (Move Order) dapat mengubah hasil pertukaran dari imbang menjadi menang satu perwira penuh.',
      'Saat tertinggal materi berat, jangan buru-buru menyerah: periksa apakah Rajamu terkunci sehingga pengorbanan buah aktif terakhir dapat memaksa Pat (Stalemate).',
      'Taktik bertahan aktif (skak abadi, ancaman balik, dan pat) memaksa lawan tetap presisi hingga langkah terakhir.',
    ],
    commonMistakes: [
      'Langsung memakan kembali perwira secara refleks tanpa melihat ancaman skakmat baris belakang atau skak sela lawan.',
      'Menyerah terlalu cepat dalam posisi kalah materi padahal lawan lengah dan memberi peluang pengorbanan pat.',
    ],
    demoStartFen: '4r1k1/pp1b1ppp/8/1Bq5/8/8/PP2QPPP/4R1K1 w - - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'e2e8',
        san: 'Qxe8+!',
        explanation:
          'Hitam menyerang Gajah b5 dua kali (Qc5 + Bd7). Alih-alih mundur pasif atau bermain 1.Bxd7?? Rxe2, Putih menyisipkan langkah antara mematikan di e8!',
        arrows: [{ from: 'e2', to: 'e8', color: 'green' }],
      },
      {
        uci: 'd7e8',
        san: 'Bxe8',
        explanation:
          'Paksa! Gajah d7 tertarik keluar dari tugasnya untuk mengambil Menteri Putih.',
      },
      {
        uci: 'e1e8',
        san: 'Rxe8+',
        explanation:
          'Putih membalas dengan skak di baris ke-8, memaksa Menteri Hitam turun menyelamatkan Raja.',
        arrows: [{ from: 'e8', to: 'g8', color: 'red' }],
      },
      {
        uci: 'c5f8',
        san: 'Qf8',
        explanation: 'Satu-satunya cara menutup skakmat baris belakang.',
      },
      {
        uci: 'e8f8',
        san: 'Rxf8+',
        explanation:
          'Putih menyapu bersih Menteri Hitam dan mempertahankan Gajah b5 tetap hidup.',
      },
      {
        uci: 'g8f8',
        san: 'Kxf8',
        explanation:
          'Hasil akhir dari satu Zwischenzug tepat: Putih unggul satu Gajah penuh yang langsung memenangkan endgame.',
      },
    ],
    drills: [
      {
        id: 'drill-tactics-zwischenzug-check',
        title: 'Jangan Refleks Memakan Kembali!',
        prompt:
          'Hitam baru saja memakan Kuda di c3 dengan Gajah, memancing 1.bxc3?? yang akan dibalas 1...Rxd1# skakmat! Temukan Zwischenzug Putih untuk memenangkan satu Benteng bersih.',
        fen: '3r2k1/pp3pp1/2B4p/8/8/2b5/PP3PPP/3R2K1 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['d1d8', 'g8h7', 'b2c3'],
        hint: 'Perhatikan Benteng d8 lawan yang tidak terjaga. Sisipkan tangkapan dengan skak sebelum mengambil Gajah c3!',
        successExplanation:
          'Brilian! 1.Rxd8+! Kh7 2.bxc3 membuyarkan jebakan baris belakang Hitam sekaligus memenangkan satu Benteng penuh.',
        arrowsOnHint: [{ from: 'd1', to: 'd8', color: 'green' }],
      },
      {
        id: 'drill-tactics-stalemate-save',
        title: 'Pengorbanan Penyelamat Pat (Stalemate)',
        prompt:
          'Putih tertinggal satu Benteng penuh dan tiga pion, sementara Hitam mengancam Qg2#. Raja h1 dan pion a2 sudah terkunci total. Temukan pengorbanan cerdas untuk memaksa remis Pat!',
        fen: '3r3k/5ppp/8/8/8/p7/P4q2/4Q2K w - - 0 1',
        playerColor: 'w',
        solutionUci: ['e1e8'],
        hint: 'Jika Menteri Putih hilang dari papan saat ini juga, Putih tidak punya satu pun langkah legal (Pat). Paksa Hitam memakan Menterimu dengan skak!',
        successExplanation:
          'Luar biasa! 1.Qe8+!! memaksa satu-satunya balasan legal 1...Rxe8, dan Putih langsung masuk posisi Pat (Stalemate) karena Raja h1 terkepung oleh Qf2 dan pion a2 terblokir.',
        arrowsOnHint: [{ from: 'e1', to: 'e8', color: 'green' }],
      },
    ],
  },
  {
    id: 'tactics-calculation-kotov',
    category: 'tactics',
    level: 'Mahir',
    order: 19,
    title: 'Pohon Kalkulasi & Disiplin Langkah Kandidat',
    subtitle: 'Metode Kotov: daftar kandidat, urutan langkah paksa, dan mencegah blunder refleks',
    estimatedMinutes: 9,
    summary:
      'Di tingkat menengah hingga mahir, akurasi taktis tidak lagi bergantung pada melihat lebih banyak langkah secara acak, melainkan pada disiplin memilih Langkah Kandidat, menghitung jalur paling memaksa (Skak, Tangkapan, Ancaman), dan menahan dorongan refleks sebelum memeriksa balasan terkuat lawan.',
    keyPrinciples: [
      'Langkah Kandidat (Candidate Moves): identifikasi dulu 2 sampai 4 opsi langkah masuk akal sebelum mulai menghitung, lalu analisis satu per satu secara tuntas tanpa melompat bolak-balik.',
      'Urutan prioritas langkah paksa (CCT): selalu periksa Skak (Checks), Tangkapan (Captures), lalu Ancaman langsung (Threats) terlebih dahulu.',
      'Waspadai Refleks Otomatis (Conditioned Reflex): saat lawan terlihat "menggratiskan" Menteri atau perwira, berhenti sejenak dan cek apakah ada ancaman skakmat balik.',
      'Aturan Blumenfeld: sebelum benar-benar memindahkan buah, bayangkan posisi setelah langkahmu dan cek ulang apakah ada satu langkah taktis sederhana milik lawan yang terlewat.',
    ],
    commonMistakes: [
      'Menghitung cabang yang sama berulang kali (Sindrom Kotov) hingga kehabisan waktu lalu membuat langkah panik.',
      'Langsung menyambar buah "gratis" karena eforia tanpa memeriksa keselamatan Raja sendiri.',
    ],
    demoStartFen: '5rk1/pp3ppp/8/5N2/8/3R3Q/PqP2PPP/6K1 w - - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'f5e7',
        san: 'Ne7+!',
        explanation:
          'Hitam mengancam skakmat di baris pertama dengan Qb1+/Qc1+. Kandidat utama Putih wajib berupa SKAK paksa: 1.Ne7+! mengunci petak g8 dan g6 sekaligus.',
        arrows: [
          { from: 'f5', to: 'e7', color: 'green' },
          { from: 'e7', to: 'g8', color: 'red' },
        ],
      },
      {
        uci: 'g8h8',
        san: 'Kh8',
        explanation:
          'Satu-satunya langkah legal bagi Raja Hitam karena f8 ditempati Benteng dan f7 ditempati pion.',
      },
      {
        uci: 'h3h7',
        san: 'Qxh7+!!',
        explanation:
          'Langkah kandidat kedua yang paling memaksa: pengorbanan Menteri untuk membersihkan petak h7 dan membuka jalur h untuk Benteng d3.',
        arrows: [{ from: 'h3', to: 'h7', color: 'green' }],
      },
      {
        uci: 'h8h7',
        san: 'Kxh7',
        explanation: 'Raja Hitam dipaksa masuk ke petak h7.',
      },
      {
        uci: 'd3h3',
        san: 'Rh3#',
        explanation:
          'Skakmat Anastasia! Kuda e7 menutup pelarian g8 dan g6 sementara Benteng h3 menutup file-h secara fatal.',
        arrows: [
          { from: 'd3', to: 'h3', color: 'red' },
          { from: 'e7', to: 'g6', color: 'amber' },
        ],
      },
    ],
    drills: [
      {
        id: 'drill-kotov-boden-mate',
        title: 'Kalkulasi Paksa 2 Langkah: Skakmat Boden',
        prompt:
          'Raja Hitam rokade panjang dengan dua Gajah Putih membidik diagonal menyilang. Susun langkah kandidat skak paksa untuk mengeksekusi skakmat 2 langkah (Boden\'s Mate)!',
        fen: '2kr3r/pp1b1ppp/2n1p3/8/5B2/2Q5/PPP2PPP/R3KB1R w KQ - 0 1',
        playerColor: 'w',
        solutionUci: ['c3c6', 'b7c6', 'f1a6'],
        hint: 'Gajah f4 sudah menutup petak b8 dan c7. Korbankan Menteri di c6 untuk membuka diagonal a6-c8 bagi Gajah f1!',
        successExplanation:
          'Tepat! 1.Qxc6+!! bxc6 2.Ba6# adalah pola Skakmat Boden klasik: dua Gajah menyilang memotong seluruh pelarian Raja yang rokade panjang.',
        arrowsOnHint: [
          { from: 'c3', to: 'c6', color: 'green' },
          { from: 'f1', to: 'a6', color: 'amber' },
        ],
      },
      {
        id: 'drill-kotov-avoid-reflex',
        title: 'Tahan Refleks: Jangan Asal Makan Menteri!',
        prompt:
          'Menteri Hitam di e5 terlihat bisa dimakan gratis dengan 1.Nxe5??, namun itu kalah seketika karena 1...Rxc1# skakmat! Gunakan disiplin kandidat CCT (Skak dulu!) untuk memenangkan partai.',
        fen: '2r3k1/1R3ppp/p7/4qb2/8/5N2/5PPP/2Q3K1 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['c1c8', 'e5e8', 'c8e8'],
        hint: 'Alih-alih memakan Qe5 secara refleks, periksa kandidat SKAK pada Benteng c8 yang tidak terjaga!',
        successExplanation:
          'Disiplin kalkulasi sempurna! 1.Qxc8+! langsung melenyapkan ancaman skakmat lawan sekaligus memaksa 1...Qe8 2.Qxe8# skakmat.',
        arrowsOnHint: [{ from: 'c1', to: 'c8', color: 'green' }],
      },
    ],
  },
  {
    id: 'strategy-greek-gift-attack',
    category: 'strategy',
    level: 'Menengah',
    order: 20,
    title: 'Serangan Sayap Raja & Pengorbanan Gajah (Bxh7+)',
    subtitle: '5 syarat sukses Greek Gift, rokade berlawanan, dan cara mematahkannya',
    estimatedMinutes: 9,
    summary:
      'Serangan sayap raja harus dilandasi faktor objektif, bukan sekadar harapan. Pengorbanan Gajah klasik di h7 (Greek Gift Sacrifice) adalah senjata turnamen paling terkenal untuk menghancurkan benteng rokade pendek, namun hanya bekerja jika seluruh syarat posisionalnya terpenuhi.',
    keyPrinciples: [
      '5 syarat sukses Bxh7+!: (1) Pion e5 menutup petak f6 dari Kuda bertahan, (2) Kuda f3 siap melompat Ng5+, (3) Menteri siap masuk ke h5, (4) Gajah c1 mengawasi g5/h6, (5) Tidak ada buah Hitam yang mudah menjaga h7.',
      'Jika Hitam bisa memindahkan Kuda ke f6/f8 atau memiliki Gajah/Menteri di diagonal b1-h7 (misalnya ...Bf5), pengorbanan Bxh7+ umumnya gagal.',
      'Saat kedua Raja rokade ke arah berlawanan (Opposite-Side Castling), permainan berubah menjadi adu cepat badai pion: setiap satu tempo sangat menentukan siapa yang menghancurkan perisai raja lebih dulu.',
      'Serangan sayap paling efektif ketika pusat papan tertutup atau terkunci sehingga lawan sulit melancarkan serangan balik di pusat.',
    ],
    commonMistakes: [
      'Mengorbankan Gajah di h7 tanpa mengecek apakah lawan bisa menjawab ...Bf5 atau ...Nf6 untuk menutup serangan.',
      'Membuang tempo dengan langkah pasif saat situasi rokade berlawanan menuntut dorongan pion agresif segera.',
    ],
    demoStartFen: 'r1bq1rk1/ppp1bppp/2n1p3/3pP3/3P4/3B1N2/PPP2PPP/R1BQR1K1 w - - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'd3h7',
        san: 'Bxh7+!',
        explanation:
          'Kelima syarat Greek Gift terpenuhi: pion e5 menutup f6, Nf3 siap ke g5, Qd1 siap ke h5, Bc1 mengawasi g5/h6, dan h7 tidak punya penjaga tambahan.',
        arrows: [
          { from: 'd3', to: 'h7', color: 'green' },
          { from: 'e5', to: 'f6', color: 'amber' },
        ],
      },
      {
        uci: 'g8h7',
        san: 'Kxh7',
        explanation: 'Raja Hitam ditarik keluar dari sarang rokadenya.',
      },
      {
        uci: 'f3g5',
        san: 'Ng5+',
        explanation:
          'Gelombang kedua langsung tiba dengan skak sambil membuka jalan Menteri menuju h5.',
        arrows: [{ from: 'f3', to: 'g5', color: 'green' }],
      },
      {
        uci: 'h7g8',
        san: 'Kg8',
        explanation:
          'Jika Raja maju 2...Kg6, Putih mendorong 3.h4-h5+ atau 3.Qd3+ dengan serangan mematikan.',
      },
      {
        uci: 'd1h5',
        san: 'Qh5',
        explanation:
          'Menteri masuk mengancam Qh7# langsung! Hitam terpaksa membuang Gajah (3...Bxg5) atau mencoba memberi ruang kabur.',
        arrows: [{ from: 'h5', to: 'h7', color: 'red' }],
      },
      {
        uci: 'f8e8',
        san: 'Re8?',
        explanation:
          'Percobaan memberi ruang kabur di f8 malah membiarkan titik f7 tanpa penjaga.',
      },
      {
        uci: 'h5f7',
        san: 'Qxf7+',
        explanation: 'Menteri menyambar f7 dengan tempo skak.',
      },
      {
        uci: 'g8h8',
        san: 'Kh8',
        explanation: 'Raja dipaksa mundur ke sudut.',
      },
      {
        uci: 'f7h5',
        san: 'Qh5+',
        explanation: 'Memaksa Raja kembali ke g8 agar Menteri bisa menguasai h7.',
      },
      {
        uci: 'h8g8',
        san: 'Kg8',
        explanation: 'Paksa.',
      },
      {
        uci: 'h5h7',
        san: 'Qh7+',
        explanation: 'Raja didorong keluar menuju f8.',
      },
      {
        uci: 'g8f8',
        san: 'Kf8',
        explanation: 'Satu-satunya petak tersisa.',
      },
      {
        uci: 'h7h8',
        san: 'Qh8#',
        explanation:
          'Skakmat klasik! Gajah e7 dan Benteng e8 justru memblokir pelarian Raja Hitam sendiri.',
      },
    ],
    drills: [
      {
        id: 'drill-greek-gift-sac',
        title: 'Luncurkan Pengorbanan Gajah Klasik',
        prompt:
          'Seluruh syarat Greek Gift sudah lengkap di papan (pion e5, Nf3, Qd1, Bc1 aktif, tanpa Kuda f6). Jalankan urutan serangan 3 langkah Putih!',
        fen: 'r1bq1rk1/ppp1bppp/2n1p3/3pP3/3P4/3B1N2/PPP2PPP/R1BQR1K1 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['d3h7', 'g8h7', 'f3g5', 'h7g8', 'd1h5'],
        hint: 'Mulai dengan 1.Bxh7+! lalu susul dengan 2.Ng5+ dan 3.Qh5 untuk mengancam skakmat di h7.',
        successExplanation:
          'Sempurna! Setelah 1.Bxh7+! Kxh7 2.Ng5+ Kg8 3.Qh5, Hitam tidak punya pertahanan memadai terhadap ancaman Qh7# tanpa kehilangan materi besar.',
        arrowsOnHint: [
          { from: 'd3', to: 'h7', color: 'green' },
          { from: 'f3', to: 'g5', color: 'amber' },
        ],
      },
      {
        id: 'drill-greek-gift-defense',
        title: 'Tangkis Greek Gift secara Akurat',
        prompt:
          'Putih baru saja mengorbankan Gajahnya di h7 lalu bermain Ng5+ dan Qh5 mengancam Qh7#. Namun pion e6 Hitam sudah tidak ada sehingga diagonal c8-h3 terbuka. Temukan langkah bertahan yang mematahkan serangan Putih!',
        fen: 'r1bq1rk1/pp3pp1/2n5/3pP1NQ/3P4/8/PPP2PPP/R1B1R1K1 b - - 0 1',
        playerColor: 'b',
        solutionUci: ['c8f5'],
        hint: 'Pindahkan Gajah c8 ke diagonal b1-h7 agar langsung menjaga petak vital h7!',
        successExplanation:
          'Tepat sekali! 1...Bf5! melindungi petak h7 dengan kokoh sekaligus mengembangkan perwira. Karena pengorbanan Putih gagal menembus h7, Hitam kini unggul satu perwira penuh.',
        arrowsOnHint: [
          { from: 'c8', to: 'f5', color: 'green' },
          { from: 'f5', to: 'h7', color: 'blue' },
        ],
      },
    ],
  },
  {
    id: 'strategy-imbalances-exchanges',
    category: 'strategy',
    level: 'Lanjutan',
    order: 21,
    title: 'Ketidakseimbangan Posisi & Seni Pertukaran',
    subtitle: 'Kerangka Imbalances Silman dan prinsip pertukaran perwira menuju endgame menang',
    estimatedMinutes: 9,
    summary:
      'Menyusun rencana di middlegame bukan soal menebak langkah indah, melainkan membaca Ketidakseimbangan (Imbalances) di papan lalu memutuskan perwira mana yang harus ditukar dan mana yang harus dipertahankan.',
    keyPrinciples: [
      'Daftar Imbalances inti (Silman): perwira minor unggul (Gajah vs Kuda), struktur pion, ruang, penguasaan file/petak lemah, inisiatif, dan keamanan raja.',
      'Aturan emas pertukaran: tukar perwiramu yang paling pasif dengan perwira lawan yang paling aktif; hindari pertukaran jika kamu sedang menyerang raja atau unggul ruang.',
      'Ketika ruang gerakmu sempit, menukar perwira justru melegakan posisi karena perwira yang tersisa punya ruang lebih lapang.',
      '"The Dream of a Pawn Ending" (Aagaard): jika unggul pion lolos jauh atau struktur endgame menang, tukar Benteng/perwira terakhir untuk mematikan seluruh kontra-serangan lawan.',
    ],
    commonMistakes: [
      'Menukar perwira aktif milik sendiri hanya karena takut terhadap ketegangan di papan.',
      'Menyisakan Benteng lawan di papan saat sudah unggul pion lolos jauh, sehingga memberi peluang taktik dan skak abadi.',
    ],
    demoStartFen: '2b2rk1/pp3ppp/2p1pn2/3pP1B1/3P4/2P2N2/PP3PPP/3RR1K1 w - - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'g5f6',
        san: 'Bxf6!',
        explanation:
          'Baca imbalances-nya: Gajah c8 Hitam adalah "pion tinggi" yang terkubur di belakang pion c6-d5-e6. Kuda f6 adalah SATU-SATUNYA perwira ringan aktif Hitam. Tukar segera!',
        arrows: [
          { from: 'g5', to: 'f6', color: 'green' },
          { from: 'c8', to: 'e6', color: 'red' },
        ],
      },
      {
        uci: 'g7f6',
        san: 'gxf6',
        explanation:
          'Hitam terpaksa merusak perisai pion rajanya sendiri dan membuka petak lemah di sekitar Raja.',
      },
      {
        uci: 'e5f6',
        san: 'exf6',
        explanation:
          'Pion f6 Putih kini menjadi pasak permanen yang menjepit posisi Raja Hitam.',
        arrows: [{ from: 'f6', to: 'g7', color: 'amber' }],
      },
      {
        uci: 'g8h8',
        san: 'Kh8',
        explanation: 'Hitam mencoba menyingkir dari potensi file-g.',
      },
      {
        uci: 'f3e5',
        san: 'Ne5!',
        explanation:
          'Kuda Putih mendarat di pos terdepan e5 yang dominan, sementara Gajah c8 Hitam tetap lumpuh terkurung pionnya sendiri.',
        arrows: [{ from: 'f3', to: 'e5', color: 'green' }],
      },
    ],
    drills: [
      {
        id: 'drill-imbalances-good-vs-bad',
        title: 'Eliminasi Perwira Aktif Tunggal Lawan',
        prompt:
          'Gajah c8 Hitam terkubur oleh pion c6-d5-e6, sehingga Kuda f6 adalah satu-satunya perwira aktif mereka. Lakukan pertukaran strategis yang merusak struktur raja sekaligus meninggalkan Hitam dengan Gajah buruk!',
        fen: '2b2rk1/pp3ppp/2p1pn2/3pP1B1/3P4/2P2N2/PP3PPP/3RR1K1 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['g5f6', 'g7f6', 'e5f6'],
        hint: 'Tukar Gajah g5 dengan Kuda f6, lalu rebut balik pion f6 untuk menanam pasak kuat di depan Raja Hitam.',
        successExplanation:
          'Tepat! 1.Bxf6! gxf6 2.exf6 menghancurkan struktur raja Hitam dan memastikan Kuda Putih kelak mendominasi Gajah buruk c8.',
        arrowsOnHint: [{ from: 'g5', to: 'f6', color: 'green' }],
      },
      {
        id: 'drill-exchanges-pawn-endgame',
        title: 'Tukar Benteng Menuju Endgame Pion Menang',
        prompt:
          'Putih punya pion lolos di a6, tetapi Benteng Hitam di e7 siap bergeser ke a7 untuk memblokade. Terapkan prinsip pertukaran menuju endgame pion yang langsung menang!',
        fen: '8/4r1pp/P4k2/8/8/8/5PPP/4R1K1 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['e1e7', 'f6e7', 'a6a7'],
        hint: 'Hitung posisi setelah pertukaran Benteng di e7: apakah Raja Hitam masih berada di dalam persegi pion a6?',
        successExplanation:
          'Sangat presisi! 1.Rxe7! Kxe7 2.a7! menyingkirkan satu-satunya penghalang promosi. Raja Hitam di e7 jauh di luar persegi pion, sehingga a8=Q tidak terhentikan.',
        arrowsOnHint: [
          { from: 'e1', to: 'e7', color: 'green' },
          { from: 'a6', to: 'a7', color: 'amber' },
        ],
      },
    ],
  },
  {
    id: 'strategy-prophylaxis-blockade',
    category: 'strategy',
    level: 'Mahir',
    order: 22,
    title: 'Profilaksis, Blokade & Kompleks Petak Lemah',
    subtitle: 'Mencegah rencana lawan sebelum terjadi dan menaklukkan lubang fianchetto',
    estimatedMinutes: 9,
    summary:
      'Pemain tingkat lanjut tidak hanya memikirkan rencananya sendiri, tetapi juga mencegah rencana lawan (Profilaksis). Ketika menghadapi pion terisolasi/lolos, pasang Blokade dengan Kuda; ketika lawan kehilangan Gajah fianchetto, kuasai seluruh kompleks petak lemah di sekitar Rajanya.',
    keyPrinciples: [
      'Profilaksis: sebelum melangkah, tanyakan selalu "Apa rencana terbaik lawan jika ini gilirannya?" lalu matikan sumber kontra-serangannya terlebih dahulu.',
      'Blokade (Nimzowitsch): tempatkan perwira tepat di petak depan pion bebas/terisolasi lawan agar pion itu tidak bisa maju dan membebaskan posisi. Kuda adalah pemblokade terbaik karena tetap menembak melewati pion.',
      'Kompleks Petak Lemah (f6-g7-h6): begitu pihak yang ber-fianchetto (...g6) kehilangan Gajah petak gelapnya, lubang di f6, g7, dan h6 menjadi landasan serangan skakmat yang sangat mematikan.',
      'Jangan mendorong pion sayap raja secara sembarangan ketika lawan masih memegang Gajah warna yang sama dengan petak yang kamu tinggalkan.',
    ],
    commonMistakes: [
      'Membiarkan pion terisolasi lawan mendorong maju (...d4) untuk mencairkan kelemahannya dan mengaktifkan perwiranya.',
      'Menukar Gajah fianchetto penjaga raja tanpa memastikan lawan tidak punya Menteri + Gajah untuk masuk ke petak gelap.',
    ],
    demoStartFen: '2b2rk1/ppp2p1p/1q1p2p1/3P1P2/8/2Q1B3/PPP3PP/5R1K w - - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'e3h6',
        san: 'Bh6!',
        explanation:
          'Hitam sudah memainkan ...g6 tetapi tidak lagi memiliki Gajah petak gelap. Gajah Putih langsung menduduki lubang h6, mengancam Qg7# sekaligus menyerang Benteng f8!',
        arrows: [
          { from: 'e3', to: 'h6', color: 'green' },
          { from: 'c3', to: 'g7', color: 'red' },
        ],
      },
      {
        uci: 'f7f6',
        san: 'f6',
        explanation:
          'Hitam terpaksa menutup diagonal a1-h8 untuk mencegah skakmat langsung di g7, namun meninggalkan Benteng f8.',
      },
      {
        uci: 'h6f8',
        san: 'Bxf8',
        explanation: 'Putih menyambar Benteng sambil tetap menguasai petak gelap.',
      },
      {
        uci: 'g8f8',
        san: 'Kxf8',
        explanation: 'Raja terpaksa memakan balik dan semakin terekspos.',
      },
      {
        uci: 'c3f6',
        san: 'Qxf6+',
        explanation:
          'Menteri masuk ke lubang f6 dengan skak, menguasai penuh kompleks petak gelap.',
        arrows: [{ from: 'c3', to: 'f6', color: 'green' }],
      },
      {
        uci: 'f8g8',
        san: 'Kg8',
        explanation: 'Jika 3...Ke8, 4.Re1+ mengakhiri perlawanan lebih cepat.',
      },
      {
        uci: 'f6f7',
        san: 'Qf7+',
        explanation: 'Mendorong Raja Hitam ke sudut papan.',
      },
      {
        uci: 'g8h8',
        san: 'Kh8',
        explanation: 'Paksa.',
      },
      {
        uci: 'f7f8',
        san: 'Qf8#',
        explanation:
          'Skakmat! Inilah bahaya fatal ketika kompleks petak gelap f6-g7-h6 ditinggalkan tanpa Gajah penjaga.',
      },
    ],
    drills: [
      {
        id: 'drill-prophylaxis-blockade',
        title: 'Pasang Blokade Sempurna di Depan Pion Terisolasi',
        prompt:
          'Hitam memiliki pion menteri terisolasi (IQP) di d5 dan siap mendorong ...d4 untuk membebaskan posisinya. Terapkan profilaksis dan blokade klasik ala Nimzowitsch!',
        fen: '2rq1rk1/pp2bppp/2n1pn2/3p4/8/2N2NP1/PP2PPBP/2RQ1RK1 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['f3d4'],
        hint: 'Tempatkan Kuda Putih tepat di petak di depan pion d5 agar dorongan ...d4 mati total sekaligus memusatkan Kuda.',
        successExplanation:
          'Tepat! 1.Nd4! menghentikan dorongan ...d4 secara profilaksis, memblokade pion terisolasi di petak aman, serta mengaktifkan diagonal panjang Gajah g2.',
        arrowsOnHint: [{ from: 'f3', to: 'd4', color: 'green' }],
      },
      {
        id: 'drill-weak-dark-squares',
        title: 'Tutup Lubang f6 untuk Skakmat Tak Terbendung',
        prompt:
          'Menteri Putih sudah masuk ke h6, namun Hitam masih bisa bertahan bila pion f7 bergerak. Kuasai lubang gelap f6 untuk mengunci skakmat di g7!',
        fen: '2b2rk1/pp3p1p/3p2pQ/q2P1P2/8/8/PPP3PP/5R1K w - - 0 1',
        playerColor: 'w',
        solutionUci: ['f5f6', 'g8h8', 'h6g7'],
        hint: 'Jangan makan 1.fxg6? yang justru membuka jalan pertahanan lawan. Dorong pion ke lubang gelap f6!',
        successExplanation:
          'Mematikan! 1.f6! menduduki lubang gelap f6 secara permanen; Gajah terang c8 tidak dapat menjangkau f6 maupun g7, sehingga 2.Qg7# tak terbendung.',
        arrowsOnHint: [
          { from: 'f5', to: 'f6', color: 'green' },
          { from: 'h6', to: 'g7', color: 'red' },
        ],
      },
    ],
  },
  {
    id: 'endgame-square-outside-passer',
    category: 'endgame',
    level: 'Dasar',
    order: 23,
    title: 'Aturan Persegi, Pion Lolos Luar & Jebakan Pat',
    subtitle: 'Menghitung balapan pion secara instan dan memakai pion jauh sebagai umpan',
    estimatedMinutes: 7,
    summary:
      'Dalam endgame pion, kamu tidak perlu menghitung langkah satu per satu untuk tahu apakah Raja mampu mengejar pion bebas lawan. Kuasai Aturan Persegi (Rule of the Square), teknik Pion Lolos Luar (Outside Passed Pawn), serta jebakan remis Pion Benteng dengan Gajah warna salah.',
    keyPrinciples: [
      'Aturan Persegi (Rule of the Square): buat persegi imajiner dari pion hingga petak promosinya. Jika Raja lawan bisa melangkah masuk ke dalam persegi saat gilirannya, pion terkejar; jika tidak, pion promosi.',
      'Bergerak secara diagonal menghemat langkah Raja: satu langkah diagonal maju mendekatkan Raja ke pion sekaligus ke petak promosinya.',
      'Pion Lolos Luar (Outside Passed Pawn): dorong pion bebas di sayap jauh sebagai umpan untuk menarik Raja lawan keluar dari medan utama, lalu serbu pion lawan di sayap seberang dengan Rajamu.',
      'Pion Benteng (file a/h) + Gajah warna salah: jika warna petak promosi berbeda dari warna Gajahmu, Raja lawan cukup duduk di sudut promosi dan hasilnya selalu remis (jebakan Pat).',
    ],
    commonMistakes: [
      'Menggerakkan Raja lurus ke samping alih-alih diagonal ketika berusaha masuk ke dalam persegi pion lawan.',
      'Mencoba melindungi pion lolos luar secara pasif padahal tugas utamanya adalah menjadi umpan pengalih Raja lawan.',
    ],
    demoStartFen: '8/5pp1/8/3k4/P4P2/3K2P1/8/8 w - - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'a4a5',
        san: 'a5!',
        explanation:
          'Pion a adalah Pion Lolos Luar (Outside Passed Pawn). Putih mendorongnya maju bukan agar ia promosi sendiri, melainkan untuk menarik Raja Hitam jauh ke sayap menteri!',
        arrows: [{ from: 'a4', to: 'a8', color: 'green' }],
      },
      {
        uci: 'd5c5',
        san: 'Kc5',
        explanation: 'Raja Hitam terpaksa masuk ke persegi pion a5 agar tidak promosi.',
      },
      {
        uci: 'a5a6',
        san: 'a6',
        explanation: 'Terus menyeret Raja Hitam makin jauh dari pion f7 dan g7.',
      },
      {
        uci: 'c5b6',
        san: 'Kb6',
        explanation: 'Hitam akhirnya mendekati pion a6, tetapi meninggalkan sayap raja tanpa penjaga.',
      },
      {
        uci: 'd3d4',
        san: 'Kd4!',
        explanation:
          'Kini giliran Raja Putih menyerang masuk! Pion a6 telah menuntaskan tugas umpannya.',
        arrows: [{ from: 'd3', to: 'e5', color: 'amber' }],
      },
      {
        uci: 'b6a6',
        san: 'Kxa6',
        explanation: 'Hitam memakan umpan, namun Rajanya kini terdampar di tepi papan.',
      },
      {
        uci: 'd4e5',
        san: 'Ke5!',
        explanation:
          'Raja Putih menyerbu menuju f7 dan g7 jauh lebih cepat daripada Raja Hitam bisa kembali.',
        arrows: [{ from: 'e5', to: 'f7', color: 'green' }],
      },
      {
        uci: 'a6b6',
        san: 'Kb6',
        explanation: 'Hitam berlari pulang tetapi sudah terlambat beberapa tempo.',
      },
      {
        uci: 'e5d6',
        san: 'Kd6',
        explanation:
          'Putih segera menyapu pion sayap raja Hitam dan mempromosikan pion f/g dengan mudah.',
      },
    ],
    drills: [
      {
        id: 'drill-endgame-square-rule',
        title: 'Masuk ke Dalam Persegi Pion',
        prompt:
          'Pion Hitam di a5 berlari menuju a1 (persegi a5-e5-e1-a1). Raja Putih di f6 hanya punya satu jalan masuk ke dalam persegi untuk mengejarnya. Temukan jalur yang tepat!',
        fen: '8/8/5K2/p7/8/8/8/6k1 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['f6e5', 'a5a4', 'e5d4', 'a4a3', 'd4c3'],
        hint: 'Langkah lurus 1.Ke6? masih berada di luar persegi (baris 6). Melangkahlah DIAGONAL masuk ke sudut persegi di e5!',
        successExplanation:
          'Tepat! 1.Ke5! melangkah masuk ke sudut persegi a5-e5-e1-a1. Setelah 1...a4 2.Kd4 a3 3.Kc3, Raja Putih terus mengikuti diagonal dan menangkap pion tepat di a1/b2.',
        arrowsOnHint: [{ from: 'f6', to: 'e5', color: 'green' }],
      },
      {
        id: 'drill-endgame-outside-passer',
        title: 'Manfaatkan Pion Lolos Luar sebagai Umpan',
        prompt:
          'Dorong pion lolos luar di h5 untuk menyeret Raja Hitam ke tepi papan, lalu serbu pion sayap menteri Hitam dengan Raja Putih!',
        fen: '8/1p6/2p5/5k1P/1P1K4/8/8/8 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['h5h6', 'f5g6', 'd4c5', 'g6h6', 'c5b6'],
        hint: 'Mulai dengan mendorong pion h6 untuk memaksa Raja Hitam pergi ke g6, lalu langsung serbu dengan Kc5!',
        successExplanation:
          'Sempurna! 1.h6! Kg6 2.Kc5! Kxh6 3.Kb6 memanfaatkan prinsip Pion Lolos Luar: pion b7 dan c6 Hitam rontok seketika sementara pion b4 Putih siap promosi.',
        arrowsOnHint: [
          { from: 'h5', to: 'h6', color: 'green' },
          { from: 'd4', to: 'c5', color: 'amber' },
        ],
      },
    ],
  },
  {
    id: 'endgame-opposite-bishops-triangulation',
    category: 'endgame',
    level: 'Lanjutan',
    order: 24,
    title: 'Triangulasi, Gajah Berlawanan Warna & Dua Kelemahan',
    subtitle: 'Menyerahkan giliran (Zugzwang) dengan segitiga Raja dan menembus blokade endgame',
    estimatedMinutes: 9,
    summary:
      'Ketika pendekatan langsung justru membuatmu kehilangan oposisi, teknik Triangulasi memungkinkan Rajamu "membuang satu tempo" dan memaksa lawan masuk Zugzwang. Sementara di endgame Gajah berlawanan warna, satu pion lolos mudah diblokade, sehingga kemenangan menuntut Prinsip Dua Kelemahan.',
    keyPrinciples: [
      'Triangulasi: gerakkan Raja membentuk segitiga kecil (mundur/menyamping dulu, lalu maju diagonal) untuk kembali ke petak target dengan giliran kini berada di tangan lawan (Zugzwang).',
      'Jangan maju langsung (misal Ke3??) bila lawan bisa langsung membalas mengambil oposisi langsung (Ke5!) dan mendesak Rajamu mundur.',
      'Gajah Berlawanan Warna (Opposite-Colored Bishops): pihak bertahan sering bisa menahan remis meski kalah 1 sampai 2 pion dengan memblokade jalur pada petak warna Gajahnya.',
      'Prinsip Dua Kelemahan: untuk menang di endgame Gajah berlawanan warna maupun endgame tenang lainnya, ciptakan dua ancaman/pion lolos terpisah jauh (minimal 3+ file) agar Gajah tunggal lawan tidak mampu menjaga keduanya sekaligus.',
    ],
    commonMistakes: [
      'Melangkah lurus ke depan tanpa memeriksa siapa yang mendapat Oposisi Langsung.',
      'Membiarkan dua pion lolos terlalu berdekatan di endgame Gajah berlawanan warna sehingga Gajah lawan bisa memblokade keduanya dari satu diagonal.',
    ],
    demoStartFen: '8/8/5p2/2pk1Pp1/4p1P1/2P5/4K3/8 w - - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'e2d2',
        san: 'Kd2!',
        explanation:
          'Jika Putih tergesa bermain 1.Ke3??, Hitam membalas 1...Ke5! mengambil oposisi dan mendesak Putih mundur. Dengan 1.Kd2!, Putih memulai manuver segitiga (Triangulasi) sementara pion c3 menutup petak d4!',
        arrows: [
          { from: 'e2', to: 'd2', color: 'green' },
          { from: 'd2', to: 'e3', color: 'amber' },
        ],
      },
      {
        uci: 'd5e5',
        san: 'Ke5',
        explanation:
          'Hitam mencoba menjaga pion e4 dan mempertahankan posisi pusat (1...Kd4 ilegal karena c3).',
      },
      {
        uci: 'd2e3',
        san: 'Ke3!',
        explanation:
          'Segitiga selesai! Putih tiba di e3 dengan giliran di tangan Hitam (Oposisi Langsung + Zugzwang).',
        arrows: [{ from: 'e3', to: 'e5', color: 'green' }],
      },
      {
        uci: 'e5d5',
        san: 'Kd5',
        explanation:
          'Hitam dipaksa mundur dari e5 (jika 2...Kd6, 3.Kxe4 langsung menyambar pion).',
      },
      {
        uci: 'c3c4',
        san: 'c4+!',
        explanation:
          'Pengalihan tajam! Pion c4 memaksa Raja Hitam meninggalkan perlindungan pion e4.',
        arrows: [{ from: 'c3', to: 'c4', color: 'green' }],
      },
      {
        uci: 'd5c4',
        san: 'Kxc4',
        explanation: 'Jika mundur ke e5, tetap kalah posisi dan tempo.',
      },
      {
        uci: 'e3e4',
        san: 'Kxe4',
        explanation:
          'Putih menyingkirkan pion pusat berbahaya Hitam dan siap menyapu seluruh permainan.',
      },
    ],
    drills: [
      {
        id: 'drill-endgame-triangulation',
        title: 'Triangulasi Raja Menuju Zugzwang',
        prompt:
          'Jika Putih langsung bermain 1.Ke3??, Hitam menjawab 1...Ke5! dan Putih terjebak Zugzwang. Lakukan manuver Triangulasi agar Putih yang mendapatkan Oposisi Langsung di e3!',
        fen: '8/8/5p2/2pk1Pp1/4p1P1/2P5/4K3/8 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['e2d2', 'd5e5', 'd2e3'],
        acceptedFirstMovesUci: ['e2d2', 'e2f2'],
        hint: 'Jangan langsung ke e3! Melangkahlah ke samping terlebih dahulu (Kd2! atau Kf2!) untuk membuang satu tempo, lalu baru maju diagonal ke e3 setelah lawan bergerak.',
        successExplanation:
          'Brilian! Dengan triangulasi 1.Kd2! (atau 1.Kf2!) 1...Ke5 2.Ke3!, giliran berpindah ke Hitam dan kini Hitam yang jatuh ke Zugzwang.',
        arrowsOnHint: [
          { from: 'e2', to: 'd2', color: 'green' },
          { from: 'd2', to: 'e3', color: 'amber' },
        ],
      },
      {
        id: 'drill-endgame-two-passers-ocb',
        title: 'Prinsip Dua Kelemahan di Gajah Berlawanan Warna',
        prompt:
          'Dalam endgame Gajah berlawanan warna, satu pion lolos mudah diblokade. Dorong kedua pion lolos terpisah jauh (file b dan file g) untuk memaksa Gajah Hitam kewalahan di dua sayap!',
        fen: '8/4k3/2b5/1P4P1/8/3B4/5K2/8 w - - 0 1',
        playerColor: 'w',
        solutionUci: ['b5b6', 'c6b7', 'g5g6'],
        acceptedFirstMovesUci: ['b5b6', 'g5g6'],
        hint: 'Dorong pion b6 untuk mengikat Gajah Hitam di sayap menteri, lalu dorong pion g6 di sayap sebaliknya (jarak 5 file!).',
        successExplanation:
          'Tepat! Dengan jarak 5 file antara pion b6 dan g6, Gajah tunggal Hitam tidak mungkin menjaga kedua diagonal promosi sekaligus. Inilah esensi Prinsip Dua Kelemahan.',
        arrowsOnHint: [
          { from: 'b5', to: 'b6', color: 'green' },
          { from: 'g5', to: 'g6', color: 'amber' },
        ],
      },
    ],
  },
  // =========================================================================
  // EKSPANSI KURIKULUM PEMBUKAAN LENGKAP (ORDERS 25-33)
  // =========================================================================
  {
    id: 'opening-scandinavian',
    category: 'opening',
    level: 'Menengah',
    order: 25,
    title: 'Pertahanan Skandinavia (1.e4 d5)',
    subtitle: 'Variasi Mieses-Kotroc 3...Qa5, struktur c6-e6, dan tempo Menteri',
    estimatedMinutes: 7,
    summary:
      'Pertahanan Skandinavia (ECO B01) langsung menantang pion e4 Putih pada langkah pertama. Hitam rela merelakan sedikit tempo pengembangan demi menghancurkan pusat Putih dengan cepat dan membangun benteng pion c6-e6 yang sangat kokoh.',
    keyPrinciples: [
      'Setelah 1.e4 d5 2.exd5 Qxd5, Putih wajib memanfaatkan tempo dengan 3.Nc3! lalu merebut pusat dengan 4.d4.',
      'Untuk Hitam, petak 3...Qa5 (Mieses-Kotroc) atau 3...Qd6 menjaga Menteri tetap aktif sambil menghindari serangan beruntun.',
      'Keluarkan Gajah terang (Bf5 atau Bg4) SEBELUM mendorong ...e6 agar Gajah c8 tidak terkurung di balik rantai pion.',
      'Target strategis Hitam jangka panjang adalah memberi tekanan ke pion d4 dan b2 melalui struktur mirip Caro-Kann.',
    ],
    commonMistakes: [
      'Hitam bermain ...e6 terlalu dini sebelum mengeluarkan Gajah c8, menghasilkan Gajah buruk sepanjang partai.',
      'Hitam memindahkan Menteri berkali-kali secara sia-sia tanpa mengembangkan perwira ringan dan rokade.',
      'Putih bermain 3.c4? yang tidak memberi tempo pada Menteri dan melemahkan petak d4.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'b',
    demoSteps: [
      {
        uci: 'e2e4',
        san: 'e4',
        explanation: 'Putih membuka dengan pion raja untuk menguasai pusat.',
      },
      {
        uci: 'd7d5',
        san: 'd5',
        explanation: 'Pertahanan Skandinavia! Hitam langsung menantang pusat e4 sejak langkah 1.',
        arrows: [{ from: 'd5', to: 'e4', color: 'blue' }],
      },
      {
        uci: 'e4d5',
        san: 'exd5',
        explanation: 'Tanggapan paling prinsipil; Putih menerima tantangan pusat.',
      },
      {
        uci: 'd8d5',
        san: 'Qxd5',
        explanation: 'Hitam langsung merebut kembali pion pusat (alternatif modern adalah 2...Nf6).',
      },
      {
        uci: 'b1c3',
        san: 'Nc3!',
        explanation: 'Putih berkembang dengan tempo, mengusir Menteri Hitam dari pusat.',
        arrows: [{ from: 'c3', to: 'd5', color: 'green' }],
      },
      {
        uci: 'd5a5',
        san: 'Qa5',
        explanation: 'Variasi Mieses-Kotroc: Menteri mundur ke petak aman sambil tetap mengikat Kuda c3 secara tidak langsung.',
      },
      {
        uci: 'd2d4',
        san: 'd4',
        explanation: 'Putih mendirikan pusat pion dan membuka diagonal Gajah gelap c1.',
      },
      {
        uci: 'g8f6',
        san: 'Nf6',
        explanation: 'Pengembangan alami yang mengontrol e4 dan d5.',
      },
      {
        uci: 'g1f3',
        san: 'Nf3',
        explanation: 'Putih menjaga d4 dan menyiapkan rokade pendek.',
      },
      {
        uci: 'c7c6',
        san: 'c6',
        explanation: 'Membuka jalan pulang untuk Menteri ke c7 sekaligus menahan loncatan Nd5 atau Nb5.',
      },
      {
        uci: 'f1c4',
        san: 'Bc4',
        explanation: 'Gajah Putih menargetkan diagonal a2-g8 menuju f7.',
      },
      {
        uci: 'c8f5',
        san: 'Bf5!',
        explanation: 'Langkah kunci Skandinavia: Gajah terang keluar LEBIH DULU ke f5 sebelum ...e6 dimainkan!',
        arrows: [{ from: 'c8', to: 'f5', color: 'green' }],
      },
      {
        uci: 'c1d2',
        san: 'Bd2',
        explanation: 'Putih bersiap membuka ancaman taktis pada Menteri a5 (misalnya Nd5!).',
      },
      {
        uci: 'e7e6',
        san: 'e6',
        explanation: 'Barulah sekarang Hitam menutup diagonal c4 dengan ...e6, menciptakan struktur c6-e6 yang sangat tangguh.',
      },
    ],
    drills: [
      {
        id: 'drill-scandi-tempo-development',
        title: 'Hukum Menteri Dini dengan Tempo',
        prompt:
          'Hitam baru saja merebut pion dengan 2...Qxd5. Kembangkan perwira Putih dengan tempo mengusir Menteri, lalu segera kuasai pusat!',
        fen: 'rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3',
        playerColor: 'w',
        solutionUci: ['b1c3', 'd5a5', 'd2d4'],
        hint: 'Serang Menteri d5 sambil mengembangkan Kuda sayap menteri, lalu dorong pion d ke pusat.',
        successExplanation:
          'Tepat! 3.Nc3! Qa5 4.d4 memberi Putih keunggulan ruang pusat dan tempo pengembangan gratis.',
        arrowsOnHint: [
          { from: 'b1', to: 'c3', color: 'green' },
          { from: 'd2', to: 'd4', color: 'amber' },
        ],
      },
      {
        id: 'drill-scandi-black-bf5',
        title: 'Bebaskan Gajah Sebelum Mendorong e6',
        prompt:
          'Putih baru saja bermain 6.Bc4. Jangan langsung mengunci Gajah terangmu dengan 6...e6! Keluarkan Gajah c8 terlebih dahulu ke petak aktif, lalu baru kokohkan pusat dengan ...e6.',
        fen: 'rnb1kb1r/pp2pppp/2p2n2/q7/2BP4/2N2N2/PPP2PPP/R1BQK2R b KQkq - 1 6',
        playerColor: 'b',
        solutionUci: ['c8f5', 'c1d2', 'e7e6'],
        acceptedFirstMovesUci: ['c8f5', 'c8g4'],
        hint: 'Tempatkan Gajah c8 di f5 (atau g4) di luar rantai pion sebelum menutup diagonal dengan ...e6.',
        successExplanation:
          'Sangat rapi! 6...Bf5! 7.Bd2 e6 membebaskan seluruh perwira Hitam dalam struktur Caro-Kann yang solid tanpa Gajah terkurung.',
        arrowsOnHint: [
          { from: 'c8', to: 'f5', color: 'green' },
          { from: 'e7', to: 'e6', color: 'amber' },
        ],
      },
    ],
  },
  {
    id: 'opening-scotch-petrov-philidor',
    category: 'opening',
    level: 'Dasar',
    order: 26,
    title: 'Permainan Skotlandia, Petrov & Philidor',
    subtitle: 'Pertarungan pusat terbuka 1.e4 e5 di luar Italia dan Ruy Lopez',
    estimatedMinutes: 7,
    summary:
      'Selain Italia dan Ruy Lopez, tiga sistem 1.e4 e5 yang paling sering muncul di turnamen dan permainan daring adalah Skotlandia (3.d4), Pertahanan Petrov (2...Nf6), dan Pertahanan Philidor (2...d6). Memahami jebakan simetri di sini langsung menyelamatkan banyak poin.',
    keyPrinciples: [
      'Di Permainan Skotlandia (1.e4 e5 2.Nf3 Nc6 3.d4), Putih langsung membuka pusat sejak langkah ke-3 agar permainan bebas dari manuver lambat.',
      'Di Pertahanan Petrov (2...Nf6), setelah 3.Nxe5 Hitam HARUS mengusir Kuda Putih dengan 3...d6! sebelum mengambil balik e4.',
      'Meniru secara buta (3...Nxe4??) jatuh ke jebakan klasik 4.Qe2! yang langsung memenangkan Kuda atau Menteri.',
      'Melawan Philidor (2...d6), Putih segera mendobrak pusat dengan 3.d4 dan menjaga keunggulan ruang serta perwira aktif.',
    ],
    commonMistakes: [
      'Bermain 3...Nxe4?? di Pertahanan Petrov lalu mundur 4...Nf6?? yang langsung kehilangan Menteri karena 5.Nc6+!.',
      'Di Permainan Skotlandia, Hitam membiarkan 3...exd4 4.Nxd4 tanpa menyerang balik pusat e4 (misal 4...Nf6 atau 4...Bc5).',
      'Di Philidor, Hitam bermain terlalu pasif sehingga Gajah f8 terhambat pion d6 dan e5.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'e2e4',
        san: 'e4',
        explanation: 'Putih membuka pusat raja.',
      },
      {
        uci: 'e7e5',
        san: 'e5',
        explanation: 'Hitam menjawab secara simetris.',
      },
      {
        uci: 'g1f3',
        san: 'Nf3',
        explanation: 'Menyerang pion e5 sambil berkembang.',
      },
      {
        uci: 'b8c6',
        san: 'Nc6',
        explanation: 'Melindungi pion e5 secara alami.',
      },
      {
        uci: 'd2d4',
        san: 'd4',
        explanation: 'Permainan Skotlandia (ECO C45)! Putih langsung membongkar pusat tanpa menunggu.',
        arrows: [{ from: 'd4', to: 'e5', color: 'green' }],
      },
      {
        uci: 'e5d4',
        san: 'exd4',
        explanation: 'Hitam wajib menangkap agar tidak kalah ruang pusat secara cuma-cuma.',
      },
      {
        uci: 'f3d4',
        san: 'Nxd4',
        explanation: 'Kuda Putih mendominasi pusat, membuka jalur Menteri dan pion f2-f4.',
      },
      {
        uci: 'g8f6',
        san: 'Nf6',
        explanation: 'Variasi Schmidt: Hitam langsung membalas dengan menyerang pion e4.',
      },
      {
        uci: 'd4c6',
        san: 'Nxc6',
        explanation: 'Variasi Mieses: Putih menggandakan pion c Hitam sebelum mendorong e5.',
      },
      {
        uci: 'b7c6',
        san: 'bxc6',
        explanation: 'Hitam merebut ke arah pusat dan membuka file-b untuk Benteng.',
      },
      {
        uci: 'e4e5',
        san: 'e5',
        explanation: 'Putih meraih ruang dan langsung mengusir Kuda f6 dengan tempo.',
        arrows: [{ from: 'e5', to: 'f6', color: 'green' }],
      },
      {
        uci: 'd8e7',
        san: 'Qe7',
        explanation: 'Respon tajam Hitam: mengepin pion e5 terhadap Raja e1!',
      },
      {
        uci: 'd1e2',
        san: 'Qe2',
        explanation: 'Putih melepas pin sekaligus mempertahankan pion e5.',
      },
      {
        uci: 'f6d5',
        san: 'Nd5',
        explanation: 'Kuda Hitam melompat ke petak pusat aktif; pertempuran tajam di kedua sayap dimulai.',
      },
    ],
    drills: [
      {
        id: 'drill-petrov-symmetry-trap',
        title: 'Hukum Jebakan Simetri Pertahanan Petrov',
        prompt:
          'Hitam baru saja meniru secara buta dengan 3...Nxe4??. Manfaatkan file-e yang terbuka untuk menyerang Kuda e4, dan jika ia mundur, lancarkan skak terbuka yang memenangkan Menteri Hitam!',
        fen: 'rnbqkb1r/pppp1ppp/8/4N3/4n3/8/PPPP1PPP/RNBQKB1R w KQkq - 0 4',
        playerColor: 'w',
        solutionUci: ['d1e2', 'e4f6', 'e5c6'],
        hint: 'Mainkan Qe2! untuk mengepin dan menyerang Kuda e4. Setelah Kuda mundur ke f6, lompatkan Kudamu ke c6 dengan skak terbuka!',
        successExplanation:
          'Telak! 4.Qe2! memaksa Hitam dalam krisis. Setelah 4...Nf6??, 5.Nc6+! memberi skak terbuka oleh Menteri e2 sekaligus menyambar Menteri d8!',
        arrowsOnHint: [
          { from: 'd1', to: 'e2', color: 'green' },
          { from: 'e5', to: 'c6', color: 'amber' },
        ],
      },
      {
        id: 'drill-petrov-right-defense',
        title: 'Urutan Langkah Benar di Pertahanan Petrov',
        prompt:
          'Kamu memegang Hitam setelah 1.e4 e5 2.Nf3 Nf6 3.Nxe5. Jangan langsung meniru 3...Nxe4??! Usir Kuda Putih terlebih dahulu, lalu barulah ambil kembali pion e4 dengan aman.',
        fen: 'rnbqkb1r/pppp1ppp/5n2/4N3/4P3/8/PPPP1PPP/RNBQKB1R b KQkq - 0 3',
        playerColor: 'b',
        solutionUci: ['d7d6', 'e5f3', 'f6e4'],
        hint: 'Dorong pion d untuk mengusir Kuda Putih di e5 terlebih dahulu sebelum memakan pion e4.',
        successExplanation:
          'Benar! 3...d6! memaksa 4.Nf3, baru kemudian 4...Nxe4 mengembalikan materi tanpa risiko skak terbuka di file-e.',
        arrowsOnHint: [
          { from: 'd7', to: 'd6', color: 'green' },
          { from: 'f6', to: 'e4', color: 'amber' },
        ],
      },
    ],
  },
  {
    id: 'opening-kings-gambit-vienna',
    category: 'opening',
    level: 'Menengah',
    order: 27,
    title: 'Gambit Raja & Permainan Wina',
    subtitle: 'Membuka file-f dengan f4 dan teknik membalas di pusat dengan ...d5!',
    estimatedMinutes: 8,
    summary:
      'Gambit Raja (1.e4 e5 2.f4) dan Gambit Wina (1.e4 e5 2.Nc3 Nf6 3.f4) adalah senjata agresif klasik yang mengorbankan atau menukar pion sayap demi membuka file-f dan membangun pusat raksasa. Kunci menghadapinya bukan bertahan pasif, melainkan serangan balik tepat waktu di pusat.',
    keyPrinciples: [
      'Dorongan f2-f4 bertujuan mengalihkan pion e5 Hitam dan membuka file-f bagi Benteng setelah rokade pendek.',
      'Di Gambit Wina (1.e4 e5 2.Nc3 Nf6 3.f4), menangkap 3...exf4?? adalah kesalahan serius karena 4.e5! langsung memaksa Kuda f6 pulang ke g8.',
      'Jawaban paling kuat menghadapi Gambit Wina maupun Gambit Raja adalah prinsip klasik: serang balik di pusat dengan ...d5!.',
      'Jangan pernah melupakan kelemahan diagonal e1-h4 (ancaman ...Qh4+) ketika pion f2 sudah bergerak!',
    ],
    commonMistakes: [
      'Hitam rakus memakan 3...exf4?? di Gambit Wina dan membiarkan 4.e5! melumpuhkan seluruh sayap raja Hitam.',
      'Putih mendorong 5.d4?? setelah 4.e5 Ng8 tanpa mencegah 5...Qh4+! yang merusak struktur Raja Putih.',
      'Hitam mencoba mempertahankan pion gambit ekstra terlalu lama hingga tertinggal 4 tempo pengembangan.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'e2e4',
        san: 'e4',
        explanation: 'Putih menempati pusat e4.',
      },
      {
        uci: 'e7e5',
        san: 'e5',
        explanation: 'Hitam membalas secara terbuka.',
      },
      {
        uci: 'b1c3',
        san: 'Nc3',
        explanation: 'Permainan Wina (ECO C25-C29): menjaga e4 sekaligus menyiapkan dorongan f4 dengan dukungan ekstra.',
      },
      {
        uci: 'g8f6',
        san: 'Nf6',
        explanation: 'Tanggapan paling alami Hitam, menyerang e4.',
      },
      {
        uci: 'f2f4',
        san: 'f4!',
        explanation: 'Gambit Wina! Mengancam fxe5 diikuti e5 jika Hitam tidak waspada.',
        arrows: [{ from: 'f4', to: 'e5', color: 'green' }],
      },
      {
        uci: 'd7d5',
        san: 'd5!',
        explanation: 'Prinsip emas melawan serangan sayap: balas di pusat! (3...exf4?? kalah ruang parah terhadap 4.e5!).',
        arrows: [{ from: 'd5', to: 'e4', color: 'blue' }],
      },
      {
        uci: 'f4e5',
        san: 'fxe5',
        explanation: 'Putih membuka file-f dan menyerang Kuda f6.',
      },
      {
        uci: 'f6e4',
        san: 'Nxe4',
        explanation: 'Kuda Hitam melompat aktif ke pusat alih-alih mundur pasif.',
      },
      {
        uci: 'g1f3',
        san: 'Nf3',
        explanation: 'Mengembangkan perwira sekaligus menutup ancaman ...Qh4+.',
      },
      {
        uci: 'f8e7',
        san: 'Be7',
        explanation: 'Menyiapkan rokade cepat dan mengawal g5/h4.',
      },
      {
        uci: 'd2d4',
        san: 'd4',
        explanation: 'Putih memantapkan rantai pusat d4-e5.',
      },
      {
        uci: 'e8g8',
        san: 'O-O',
        explanation: 'Hitam mengamankan Raja.',
      },
      {
        uci: 'f1d3',
        san: 'Bd3',
        explanation: 'Menantang Kuda kuat Hitam di e4 dan mengarah ke sayap raja.',
      },
      {
        uci: 'e4c3',
        san: 'Nxc3',
        explanation: 'Hitam menukar Kuda sebelum diusir.',
      },
      {
        uci: 'b2c3',
        san: 'bxc3',
        explanation: 'Struktur Putih sedikit terpecah tetapi memiliki pusat kuat dan file-f semi-terbuka.',
      },
      {
        uci: 'c7c5',
        san: 'c5',
        explanation: 'Hitam langsung menggerogoti dasar pusat d4; posisi seimbang dinamis untuk kedua pihak.',
      },
    ],
    drills: [
      {
        id: 'drill-vienna-punish-exf4',
        title: 'Hukum Keserakahan 3...exf4 di Gambit Wina',
        prompt:
          'Hitam menerima Gambit Wina dengan 3...exf4??. Dorong pion pusatmu untuk mengusir Kuda f6 pulang ke kandang, lalu kembangkan Kuda untuk menutup ancaman ...Qh4+!',
        fen: 'rnbqkb1r/pppp1ppp/5n2/8/4Pp2/2N5/PPPP2PP/R1BQKBNR w KQkq - 0 4',
        playerColor: 'w',
        solutionUci: ['e4e5', 'f6g8', 'g1f3'],
        hint: 'Dorong e4-e5! memaksa Kuda f6 mundur ke g8, lalu mainkan Nf3 (bukan d4 yang memberi ...Qh4+!).',
        successExplanation:
          'Sempurna! 4.e5! memaksa 4...Ng8 karena semua petak maju dikawal Putih, dan 5.Nf3 mencegah 5...Qh4+ sambil mempersiapkan d4 dan Bc4 dengan serangan mematikan.',
        arrowsOnHint: [
          { from: 'e4', to: 'e5', color: 'green' },
          { from: 'g1', to: 'f3', color: 'amber' },
        ],
      },
      {
        id: 'drill-vienna-d5-counter',
        title: 'Serangan Balik Pusat Melawan Gambit Wina',
        prompt:
          'Putih baru saja mendorong 3.f4! (Gambit Wina). Terapkan prinsip klasik menghadapi serangan sayap: serang balik di pusat, lalu aktifkan Kudamu ke e4!',
        fen: 'rnbqkb1r/pppp1ppp/5n2/4p3/4PP2/2N5/PPPP2PP/R1BQKBNR b KQkq - 0 3',
        playerColor: 'b',
        solutionUci: ['d7d5', 'f4e5', 'f6e4'],
        hint: 'Jangan memakan 3...exf4! Dorong pion d ke tengah papan (3...d5!) untuk membalas di pusat.',
        successExplanation:
          'Brilian! 3...d5! 4.fxe5 Nxe4 adalah respons utama Grandmaster yang langsung menetralkan inisiatif Gambit Wina.',
        arrowsOnHint: [
          { from: 'd7', to: 'd5', color: 'green' },
          { from: 'f6', to: 'e4', color: 'amber' },
        ],
      },
    ],
  },
  {
    id: 'opening-slav-semislav',
    category: 'opening',
    level: 'Menengah',
    order: 28,
    title: 'Pertahanan Slavia & Semi-Slavia',
    subtitle: 'Mempertahankan d5 dengan 2...c6 sambil membebaskan Gajah c8',
    estimatedMinutes: 8,
    summary:
      'Jika Gambit Menteri Ditolak (2...e6) mengurung Gajah terang c8 Hitam, Pertahanan Slavia (1.d4 d5 2.c4 c6, ECO D10-D19) menyelesaikan masalah itu sejak langkah kedua. Hitam menopang d5 dengan pion c6 agar Gajah c8 bebas keluar ke f5 atau g4.',
    keyPrinciples: [
      '2...c6 melindungi pusat d5 tanpa menutup diagonal c8-h3 bagi Gajah terang Hitam.',
      'Di jalur utama Slavia (4...dxc4), Hitam mengancam menahan pion ekstra dengan ...b5 sehingga Putih bermain profilaksis 5.a4!.',
      'Begitu pion c4 diambil, Hitam langsung mengeluarkan 5...Bf5! sebelum memainkan 6...e6.',
      'Di Semi-Slavia (kombinasi ...c6 dan ...e6), Hitam membangun segitiga pion ultra-kokoh lalu meledakkan sayap menteri lewat ...dxc4 dan ...b5 (Variasi Meran).',
    ],
    commonMistakes: [
      'Putih lupa mencegah 5...b5 setelah 4...dxc4 sehingga kehilangan pion atau kompensasi.',
      'Hitam bermain 4...Bf5 terlalu dini (sebelum 4...dxc4) sehingga rentan terhadap 5.cxd5 cxd5 6.Qb3 yang langsung menyerang b7 dan d5.',
      'Hitam bermain pasif tanpa merencanakan dobrakan ...c5 atau ...e5 di middlegame.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'b',
    demoSteps: [
      {
        uci: 'd2d4',
        san: 'd4',
        explanation: 'Putih membuka dengan pion menteri.',
      },
      {
        uci: 'd7d5',
        san: 'd5',
        explanation: 'Hitam langsung mengimbangi pusat.',
      },
      {
        uci: 'c2c4',
        san: 'c4',
        explanation: 'Gambit Menteri: menantang pion d5.',
      },
      {
        uci: 'c7c6',
        san: 'c6',
        explanation: 'Pertahanan Slavia! Pion d5 dijaga tanpa mengunci Gajah terang c8.',
        arrows: [{ from: 'c8', to: 'f5', color: 'blue' }],
      },
      {
        uci: 'g1f3',
        san: 'Nf3',
        explanation: 'Putih berkembang solid sambil mengontrol e5.',
      },
      {
        uci: 'g8f6',
        san: 'Nf6',
        explanation: 'Hitam menjaga d5 dan mengontrol e4.',
      },
      {
        uci: 'b1c3',
        san: 'Nc3',
        explanation: 'Menambah tekanan ke pusat d5.',
      },
      {
        uci: 'd5c4',
        san: 'dxc4',
        explanation: 'Jalur utama Slavia! Mengambil c4 tepat waktu sebelum Gajah f1 bergerak, sekaligus mengancam ...b5.',
      },
      {
        uci: 'a2a4',
        san: 'a4!',
        explanation: 'Profilaksis klasik Putih: menghentikan rencana Hitam 5...b5 yang akan mempertahankan pion ekstra.',
        arrows: [{ from: 'a4', to: 'b5', color: 'green' }],
      },
      {
        uci: 'c8f5',
        san: 'Bf5!',
        explanation: 'Misi utama Slavia tercapai: Gajah terang keluar aktif mengontrol petak kunci e4!',
        arrows: [{ from: 'f5', to: 'e4', color: 'blue' }],
      },
      {
        uci: 'e2e3',
        san: 'e3',
        explanation: 'Membuka diagonal Gajah f1 untuk merebut kembali pion c4.',
      },
      {
        uci: 'e7e6',
        san: 'e6',
        explanation: 'Sekarang aman menutup rantai pion karena Gajah c8 sudah berada di luar.',
      },
      {
        uci: 'f1c4',
        san: 'Bxc4',
        explanation: 'Putih merebut kembali pion dengan pengembangan aktif.',
      },
      {
        uci: 'f8b4',
        san: 'Bb4',
        explanation: 'Hitam mengepin Kuda c3, mencegah Putih mudah mendorong e4.',
      },
      {
        uci: 'e1g1',
        san: 'O-O',
        explanation: 'Putih rokade pendek.',
      },
      {
        uci: 'e8g8',
        san: 'O-O',
        explanation: 'Posisi seimbang kaya manuver khas turnamen Grandmaster.',
      },
    ],
    drills: [
      {
        id: 'drill-slav-free-bishop',
        title: 'Aktifkan Gajah Terang Slavia Sebelum e6',
        prompt:
          'Putih baru saja bermain 5.a4 untuk menghentikan ...b5. Manfaatkan keunggulan utama Pertahanan Slavia dengan mengeluarkan Gajah c8 ke petak aktif sebelum mengamankan rantai pion ...e6!',
        fen: 'rnbqkb1r/pp2pppp/2p2n2/8/P1pP4/2N2N2/1P2PPPP/R1BQKB1R b KQkq - 0 5',
        playerColor: 'b',
        solutionUci: ['c8f5', 'e2e3', 'e7e6'],
        hint: 'Kembangkan Gajah c8 ke f5 untuk mengontrol e4, lalu setelah 6.e3 barulah dorong 6...e6.',
        successExplanation:
          'Tepat sekali! 5...Bf5! 6.e3 e6 memberi Hitam struktur ultra-solid dengan semua perwira bebas bergerak.',
        arrowsOnHint: [
          { from: 'c8', to: 'f5', color: 'green' },
          { from: 'e7', to: 'e6', color: 'amber' },
        ],
      },
      {
        id: 'drill-slav-prevent-b5',
        title: 'Profilaksis a4 Melawan Slavia 4...dxc4',
        prompt:
          'Hitam baru saja mengambil 4...dxc4 dan mengancam 5...b5! untuk mempertahankan pion ekstra selamanya. Hentikan rencana ...b5 terlebih dahulu, lalu buka diagonal Gajah f1 untuk merebut kembali c4!',
        fen: 'rnbqkb1r/pp2pppp/2p2n2/8/2pP4/2N2N2/PP2PPPP/R1BQKB1R w KQkq - 0 5',
        playerColor: 'w',
        solutionUci: ['a2a4', 'c8f5', 'e2e3'],
        hint: 'Dorong pion a dua petak (5.a4!) agar b5 dijaga, lalu mainkan 6.e3 untuk membuka jalan Bxc4.',
        successExplanation:
          'Cermat! 5.a4! mencegah ...b5 secara permanen, dan 6.e3 memastikan Putih merebut kembali pion c4 sambil tetap unggul ruang pusat.',
        arrowsOnHint: [
          { from: 'a2', to: 'a4', color: 'green' },
          { from: 'e2', to: 'e3', color: 'amber' },
        ],
      },
    ],
  },
  {
    id: 'opening-nimzo-grunfeld',
    category: 'opening',
    level: 'Lanjutan',
    order: 29,
    title: 'Pertahanan Nimzo-India & Grünfeld',
    subtitle: 'Kendali pusat lewat perwira: pin 3...Bb4 dan serangan balik Grünfeld ...c5!',
    estimatedMinutes: 9,
    summary:
      'Dua pertahanan paling dihormati di level Kejuaraan Dunia melawan 1.d4: Nimzo-India (ECO E20-E59) melumpuhkan kendali e4 Putih melalui pin 3...Bb4, sementara Grünfeld (ECO D70-D99) membiarkan Putih membangun pusat pion lebar lalu menghancurkannya dengan Gajah g7 dan dobrakan ...c5.',
    keyPrinciples: [
      'Di Nimzo-India (1.d4 Nf6 2.c4 e6 3.Nc3 Bb4), Hitam mencegah 4.e4 tanpa perlu menempatkan pion di d5 sejak awal.',
      'Hitam siap menukar ...Bxc3 untuk merusak struktur pion Putih (pion ganda c3-c4), lalu memblokade pion c4 itu di middlegame.',
      'Di Grünfeld (1.d4 Nf6 2.c4 g6 3.Nc3 d5), setelah pertukaran di c3 Hitam HARUS segera menyerang pusat d4 Putih dengan ...c5 dan ...Nc6.',
      'Kunci melawan kedua sistem ini bagi Putih adalah memanfaatkan sepasang Gajah dan menjaga dinamika pusat sebelum strukturnya dibekukan.',
    ],
    commonMistakes: [
      'Di Grünfeld, Hitam bermain lambat setelah 6.bxc3 Bg7 tanpa segera menekan d4 lewat ...c5, membuat pusat Putih tak terbendung.',
      'Di Nimzo-India, Hitam menukar ...Bxc3 tanpa alasan ketika Putih tidak terancam, memberikan sepasang Gajah gratis tanpa merusak struktur.',
      'Putih terburu-buru mendorong e4 tanpa kesiapan pengembangan sehingga pusatnya ambruk diserang ...c5 dan ...d5.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'b',
    demoSteps: [
      {
        uci: 'd2d4',
        san: 'd4',
        explanation: 'Putih menguasai pusat d4.',
      },
      {
        uci: 'g8f6',
        san: 'Nf6',
        explanation: 'Hitam mengontrol e4 secara fleksibel dengan perwira.',
      },
      {
        uci: 'c2c4',
        san: 'c4',
        explanation: 'Putih memperluas kendali pusat.',
      },
      {
        uci: 'e7e6',
        san: 'e6',
        explanation: 'Membuka jalan Gajah f8 menuju b4.',
      },
      {
        uci: 'b1c3',
        san: 'Nc3',
        explanation: 'Putih bersiap mendorong 4.e4 untuk mendominasi penuh pusat papan.',
      },
      {
        uci: 'f8b4',
        san: 'Bb4!',
        explanation: 'Pertahanan Nimzo-India! Mengepin Kuda c3 sehingga 4.e4 tidak lagi mudah dimainkan.',
        arrows: [{ from: 'b4', to: 'c3', color: 'green' }],
      },
      {
        uci: 'e2e3',
        san: 'e3',
        explanation: 'Variasi Rubinstein: Putih memilih pengembangan tenang dan solid.',
      },
      {
        uci: 'e8g8',
        san: 'O-O',
        explanation: 'Hitam mengamankan Raja sejak langkah ke-4.',
      },
      {
        uci: 'f1d3',
        san: 'Bd3',
        explanation: 'Gajah mengincar sayap raja dan mengontrol e4.',
      },
      {
        uci: 'd7d5',
        san: 'd5',
        explanation: 'Hitam menancapkan jangkar kuat di pusat.',
      },
      {
        uci: 'g1f3',
        san: 'Nf3',
        explanation: 'Putih menyelesaikan pengembangan sayap raja.',
      },
      {
        uci: 'c7c5',
        san: 'c5',
        explanation: 'Menyerang pusat d4 dan memberi ketegangan dinamis.',
      },
      {
        uci: 'e1g1',
        san: 'O-O',
        explanation: 'Raja Putih aman.',
      },
      {
        uci: 'b8c6',
        san: 'Nc6',
        explanation: 'Menambah tekanan ke d4.',
      },
      {
        uci: 'a2a3',
        san: 'a3',
        explanation: 'Putih meminta kejelasan status Gajah b4.',
      },
      {
        uci: 'b4c3',
        san: 'Bxc3',
        explanation: 'Hitam menukar Gajah demi memaksa pion ganda di file-c.',
      },
      {
        uci: 'b2c3',
        san: 'bxc3',
        explanation: 'Pertarungan klasik catur modern: sepasang Gajah + potensi pusat Putih melawan struktur lebih rapi milik Hitam.',
      },
    ],
    drills: [
      {
        id: 'drill-nimzo-pin-nc3',
        title: 'Pin Khas Nimzo-India ke Kuda c3',
        prompt:
          'Putih baru saja bermain 3.Nc3 dengan ancaman 4.e4. Netralkan kendali Putih atas e4 dengan langkah ciri khas Nimzo-India, lalu segera amankan Rajamu!',
        fen: 'rnbqkb1r/pppp1ppp/4pn2/8/2PP4/2N5/PP2PPPP/R1BQKBNR b KQkq - 1 3',
        playerColor: 'b',
        solutionUci: ['f8b4', 'e2e3', 'e8g8'],
        hint: 'Pin Kuda c3 dengan Gajah gelap (3...Bb4!), lalu setelah 4.e3 lakukan rokade pendek.',
        successExplanation:
          'Tepat! 3...Bb4! 4.e3 O-O adalah fondasi Nimzo-India: Raja aman secepat kilat sementara Putih belum bisa dengan nyaman mendorong e4.',
        arrowsOnHint: [
          { from: 'f8', to: 'b4', color: 'green' },
          { from: 'e8', to: 'g8', color: 'amber' },
        ],
      },
      {
        id: 'drill-grunfeld-c5-strike',
        title: 'Gempuran Pusat Grünfeld (...c5 + ...Nc6)',
        prompt:
          'Di Variasi Pertukaran Grünfeld, Putih memiliki pusat raksasa d4-e4. Jika kamu pasif, kamu akan tergilas! Segera serang pion d4 dari sayap, lalu tambah tekanan dengan Kuda!',
        fen: 'rnbqk2r/ppp1ppbp/6p1/8/2BPP3/2P5/P4PPP/R1BQK1NR b KQkq - 2 7',
        playerColor: 'b',
        solutionUci: ['c7c5', 'g1e2', 'b8c6'],
        hint: 'Dorong pion c5! untuk menantang d4 bersama Gajah g7, lalu lanjutkan dengan Nc6.',
        successExplanation:
          'Inilah ruh Pertahanan Grünfeld! 7...c5! 8.Ne2 Nc6 memfokuskan seluruh daya tembak Hitam (pion c5, Kuda c6, Gajah g7) langsung ke titik d4.',
        arrowsOnHint: [
          { from: 'c7', to: 'c5', color: 'green' },
          { from: 'b8', to: 'c6', color: 'amber' },
        ],
      },
    ],
  },
  {
    id: 'opening-catalan-dutch-benoni',
    category: 'opening',
    level: 'Lanjutan',
    order: 30,
    title: 'Pembukaan Catalan, Belanda & Benoni',
    subtitle: 'Diagonal panjang Bg2 Catalan, serangan sayap f5 Belanda, dan asimetri Benoni',
    estimatedMinutes: 9,
    summary:
      'Tiga sistem strategis tingkat lanjut di arena 1.d4: Catalan (ECO E00-E09) menggabungkan Gambit Menteri dengan fianchetto Bg2 yang mencekik sayap menteri; Belanda (1.d4 f5) membidik serangan sayap raja sejak langkah 1; dan Benoni Modern (1.d4 Nf6 2.c4 c5 3.d5) menciptakan struktur pion asimetris yang tajam.',
    keyPrinciples: [
      'Di Catalan (1.d4 Nf6 2.c4 e6 3.g3 d5 4.Bg2), Gajah g2 menekan seluruh diagonal h1-a8 dan membuat pion c4 sulit dipertahankan Hitam.',
      'Putih sering rela mengorbankan pion c4 sementara demi aktivitas Bg2 yang luar biasa, atau merebutnya kembali lewat Qc2 / Ne5.',
      'Di Benoni Modern, Hitam memiliki mayoritas pion 3-vs-2 di sayap menteri (...a6, ...b5) plus file-e semi-terbuka (...Re8 menekan e4).',
      'Di Pertahanan Belanda (1.d4 f5), Hitam mengontrol e4 sejak awal (Leningrad ...g6 atau Stonewall ...d5/...e6) namun harus mewaspadai diagonal lemah e8-h5.',
    ],
    commonMistakes: [
      'Melawan Catalan, Hitam serakah mencoba mempertahankan pion c4 dengan ...b5?? sebelum siap, lalu kehilangan Benteng a8 di diagonal panjang Bg2.',
      'Di Benoni Modern, Hitam lupa menekan e4 (...Re8) dan membiarkan Putih menghancurkan pusat dengan e4-e5 tanpa perlawanan.',
      'Di Pertahanan Belanda, Hitam menunda pengembangan sayap menteri sehingga terjebak di posisi sempit.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'd2d4',
        san: 'd4',
        explanation: 'Putih membuka dengan pion menteri.',
      },
      {
        uci: 'g8f6',
        san: 'Nf6',
        explanation: 'Hitam berkembang fleksibel.',
      },
      {
        uci: 'c2c4',
        san: 'c4',
        explanation: 'Putih meraih ruang sayap menteri.',
      },
      {
        uci: 'e7e6',
        san: 'e6',
        explanation: 'Hitam bersiap menjawab pusat dengan ...d5 atau ...Bb4.',
      },
      {
        uci: 'g2g3',
        san: 'g3',
        explanation: 'Pembukaan Catalan (ECO E01-E09)! Menyiapkan Gajah monster di g2.',
        arrows: [{ from: 'g2', to: 'a8', color: 'green' }],
      },
      {
        uci: 'd7d5',
        san: 'd5',
        explanation: 'Hitam mengklaim pusat d5.',
      },
      {
        uci: 'f1g2',
        san: 'Bg2',
        explanation: 'Gajah Catalan mulai menyinari diagonal panjang h1-a8.',
      },
      {
        uci: 'f8e7',
        san: 'Be7',
        explanation: 'Hitam mengembangkan Gajah dengan aman menuju rokade.',
      },
      {
        uci: 'g1f3',
        san: 'Nf3',
        explanation: 'Putih berkembang cepat.',
      },
      {
        uci: 'e8g8',
        san: 'O-O',
        explanation: 'Hitam mengamankan Raja.',
      },
      {
        uci: 'e1g1',
        san: 'O-O',
        explanation: 'Putih rokade dan siap bermain Catalan Terbuka maupun Tertutup.',
      },
      {
        uci: 'd5c4',
        san: 'dxc4',
        explanation: 'Catalan Terbuka: Hitam mengambil pion c4 demi membuka diagonal bagi perwiranya.',
      },
      {
        uci: 'd1c2',
        san: 'Qc2!',
        explanation: 'Langkah standar Catalan: langsung membidik pion c4 sekaligus menyokong potensi dorongan e4.',
        arrows: [{ from: 'c2', to: 'c4', color: 'green' }],
      },
      {
        uci: 'a7a6',
        san: 'a6',
        explanation: 'Hitam bersiap melancarkan ...b5 untuk menyelesaikan pengembangan Gajah c8 ke b7.',
      },
      {
        uci: 'c2c4',
        san: 'Qxc4',
        explanation: 'Putih merebut kembali pion dengan posisi aktif.',
      },
      {
        uci: 'b7b5',
        san: 'b5',
        explanation: 'Hitam merebut ruang sayap menteri dengan tempo.',
      },
      {
        uci: 'c4c2',
        san: 'Qc2',
        explanation: 'Menteri kembali aman dan tetap mengawasi diagonal b1-h7.',
      },
      {
        uci: 'c8b7',
        san: 'Bb7',
        explanation: 'Hitam menantang diagonal panjang; kedua pihak memasuki middlegame strategis kelas dunia.',
      },
    ],
    drills: [
      {
        id: 'drill-catalan-regain-c4',
        title: 'Merebut Kembali Pion Catalan dengan Qc2',
        prompt:
          'Hitam baru saja mengambil 4...dxc4 dan sudah rokade. Temukan langkah khas Putih di Catalan Terbuka untuk merebut kembali pion c4 sambil menjaga tekanan Gajah g2 tetap menyala!',
        fen: 'rnbq1rk1/ppp1bppp/4pn2/8/2pP4/5NP1/PP2PPBP/RNBQ1RK1 w - - 4 7',
        playerColor: 'w',
        solutionUci: ['d1c2', 'a7a6', 'c2c4'],
        acceptedFirstMovesUci: ['d1c2', 'f3e5', 'b1a3'],
        hint: 'Gerakkan Menteri ke c2 (7.Qc2!) untuk menyerang pion c4 sekaligus mengawasi petak e4, lalu tangkap c4 pada langkah berikutnya.',
        successExplanation:
          'Tepat! 7.Qc2! a6 8.Qxc4 (alternatif 7.Ne5 atau 7.Na3 juga kuat) mengembalikan keseimbangan materi sementara Gajah g2 terus mendominasi diagonal panjang.',
        arrowsOnHint: [
          { from: 'd1', to: 'c2', color: 'green' },
          { from: 'c2', to: 'c4', color: 'amber' },
        ],
      },
      {
        id: 'drill-benoni-queenside-break',
        title: 'Tekanan File-e & Rencana ...b5 di Benoni Modern',
        prompt:
          'Dalam Benoni Modern, Hitam memiliki file-e semi-terbuka dan mayoritas sayap menteri. Aktifkan Bentengmu menekan pusat e4 dengan tempo, lalu siapkan dorongan sayap menteri ...b5!',
        fen: 'rnbq1rk1/pp3pbp/3p1np1/2pP4/4P3/2N2N2/PP2BPPP/R1BQ1RK1 b - - 5 9',
        playerColor: 'b',
        solutionUci: ['f8e8', 'f3d2', 'a7a6'],
        acceptedFirstMovesUci: ['f8e8', 'a7a6'],
        hint: 'Tempatkan Benteng di file-e semi-terbuka (9...Re8!) menyerang e4, lalu setelah 10.Nd2 dorong 10...a6 untuk menyiapkan ...b5.',
        successExplanation:
          'Strategi khas Benoni! 9...Re8! memaksa Putih bertahan pasif di e4 (10.Nd2), memberi Hitam waktu penuh untuk menyiapkan serangan balik ...a6 dan ...b5.',
        arrowsOnHint: [
          { from: 'f8', to: 'e8', color: 'green' },
          { from: 'a7', to: 'a6', color: 'amber' },
        ],
      },
    ],
  },
  {
    id: 'opening-english-reti',
    category: 'opening',
    level: 'Menengah',
    order: 31,
    title: 'Pembukaan Inggris (1.c4) & Pembukaan Réti (1.Nf3)',
    subtitle: 'Strategi pembukaan sayap, Sisilia Terbalik, dan kontrol hipermodern',
    estimatedMinutes: 8,
    summary:
      'Tidak semua partai harus dimulai dengan pion pusat 1.e4 atau 1.d4. Pembukaan Inggris (1.c4, ECO A10-A39) dan Pembukaan Réti (1.Nf3, ECO A04-A09) mengendalikan petak pusat dari sayap, membuka kemungkinan transposisi sangat luas dan membuat lawan keluar dari hafalan rutin.',
    keyPrinciples: [
      '1.c4 langsung mengontrol petak d5 dan siap bertukar pion sayap (c4) dengan pion pusat lawan (d5) untuk mendapatkan mayoritas pusat.',
      'Melawan 1.c4 e5, Putih memainkan "Pertahanan Sisilia dengan 1 tempo ekstra" (Reversed Sicilian), sering dipadukan dengan g3 + Bg2.',
      'Di Pembukaan Réti (1.Nf3 d5 2.c4), Putih menantang pion d5 dari sayap sambil menjaga diagonal a8-h1 terbuka untuk Bg2.',
      'Penguasaan petak terang d5 adalah tema strategis utama Pembukaan Inggris (Nc3, g3, Bg2, e3/d3).',
    ],
    commonMistakes: [
      'Memainkan 1.c4 secara pasif tanpa memantau dorongan pusat lawan ...d5 atau ...e5.',
      'Di Inggris Terbalik (1.c4 e5 2.Nc3 Nf6 3.g3 d5), Putih lupa menukar 4.cxd5 dan membiarkan Hitam mendominasi ruang.',
      'Menutup sendiri diagonal Gajah g2 terlalu awal tanpa rencana strategis yang jelas.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'w',
    demoSteps: [
      {
        uci: 'c2c4',
        san: 'c4',
        explanation: 'Pembukaan Inggris! Mengontrol d5 dari sayap dan menjaga fleksibilitas struktur pusat.',
        arrows: [{ from: 'c4', to: 'd5', color: 'green' }],
      },
      {
        uci: 'e7e5',
        san: 'e5',
        explanation: 'Inggris Sisilia Terbalik: Hitam langsung menempati pusat e5.',
      },
      {
        uci: 'b1c3',
        san: 'Nc3',
        explanation: 'Menambah kendali penuh pada petak pusat d5 dan e4.',
      },
      {
        uci: 'g8f6',
        san: 'Nf6',
        explanation: 'Hitam berkembang dan menyiapkan ...d5.',
      },
      {
        uci: 'g2g3',
        san: 'g3',
        explanation: 'Putih menyiapkan fianchetto Gajah g2 yang berduet dengan Kuda c3 membidik d5.',
      },
      {
        uci: 'd7d5',
        san: 'd5',
        explanation: 'Hitam langsung membuka pusat seperti Sisilia Terbuka (tetapi dengan warna terbalik!).',
      },
      {
        uci: 'c4d5',
        san: 'cxd5!',
        explanation: 'Tukar pion sayap c4 dengan pion pusat d5 Hitam — Putih mendapat keunggulan struktural 2 pion pusat lawan 1.',
      },
      {
        uci: 'f6d5',
        san: 'Nxd5',
        explanation: 'Kuda Hitam masuk ke pusat.',
      },
      {
        uci: 'f1g2',
        san: 'Bg2!',
        explanation: 'Gajah berkembang dengan tempo menyerang Kuda d5 di diagonal panjang!',
        arrows: [{ from: 'g2', to: 'd5', color: 'green' }],
      },
      {
        uci: 'd5b6',
        san: 'Nb6',
        explanation: 'Hitam menarik Kuda ke petak aman menghindari pertukaran di d5.',
      },
      {
        uci: 'g1f3',
        san: 'Nf3',
        explanation: 'Putih mengembangkan Kuda sambil menekan pion e5.',
      },
      {
        uci: 'b8c6',
        san: 'Nc6',
        explanation: 'Hitam mempertahankan e5.',
      },
      {
        uci: 'e1g1',
        san: 'O-O',
        explanation: 'Raja Putih segera aman.',
      },
      {
        uci: 'f8e7',
        san: 'Be7',
        explanation: 'Hitam menyiapkan rokade.',
      },
      {
        uci: 'd2d3',
        san: 'd3',
        explanation: 'Menjaga c4/e4 dan membuka Gajah gelap c1 untuk tekanan ke sayap menteri.',
      },
      {
        uci: 'e8g8',
        san: 'O-O',
        explanation: 'Struktur Naga Terbalik yang sangat sehat bagi Putih dengan rencana Be3, Rc1, dan serangan sayap menteri.',
      },
    ],
    drills: [
      {
        id: 'drill-english-d5-exchange',
        title: 'Tukar Pion Sayap & Aktifkan Gajah g2',
        prompt:
          'Hitam baru saja mendorong 3...d5 di Pembukaan Inggris. Tukarkan pion sayapmu dengan pion pusat lawan, lalu kembangkan Gajah terang dengan tempo menyerang Kuda di d5!',
        fen: 'rnbqkb1r/ppp2ppp/5n2/3pp3/2P5/2N3P1/PP1PPP1P/R1BQKBNR w KQkq - 0 4',
        playerColor: 'w',
        solutionUci: ['c4d5', 'f6d5', 'f1g2'],
        hint: 'Tangkap 4.cxd5! terlebih dahulu, lalu setelah 4...Nxd5 letakkan Gajah di g2 dengan tempo.',
        successExplanation:
          'Tepat! 4.cxd5 Nxd5 5.Bg2! memberi Putih keunggulan struktur pion pusat dan tempo gratis di diagonal panjang a8-h1.',
        arrowsOnHint: [
          { from: 'c4', to: 'd5', color: 'green' },
          { from: 'f1', to: 'g2', color: 'amber' },
        ],
      },
      {
        id: 'drill-reti-center-undermine',
        title: 'Gempuran Sayap Hipermodern Pembukaan Réti',
        prompt:
          'Setelah 1.Nf3 d5, jangan tutup diagonalmu dengan 2.d4! Tantang pion pusat d5 dari sayap seperti ajaran Richard Réti, lalu siapkan fianchetto Gajah sayap raja!',
        fen: 'rnbqkbnr/ppp1pppp/8/3p4/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 2',
        playerColor: 'w',
        solutionUci: ['c2c4', 'e7e6', 'g2g3'],
        acceptedFirstMovesUci: ['c2c4', 'g2g3'],
        hint: 'Mainkan 2.c4! untuk menekan d5 dari sayap, lalu setelah 2...e6 dorong 3.g3 untuk menyiapkan Bg2.',
        successExplanation:
          'Sempurna! 2.c4! e6 3.g3 adalah ciri khas Pembukaan Réti yang fleksibel: Putih menyerang d5 dari samping tanpa melemahkan diagonal panjangnya.',
        arrowsOnHint: [
          { from: 'c2', to: 'c4', color: 'green' },
          { from: 'g2', to: 'g3', color: 'amber' },
        ],
      },
    ],
  },
  {
    id: 'opening-pirc-modern-alekhine',
    category: 'opening',
    level: 'Menengah',
    order: 32,
    title: 'Pertahanan Pirc, Modern & Alekhine',
    subtitle: 'Strategi hipermodern melawan 1.e4: pancing pusat lawan lalu bongkar!',
    estimatedMinutes: 8,
    summary:
      'Berbeda dari 1...e5 yang langsung memperebutkan pusat dengan pion, keluarga hipermodern — Alekhine (1.e4 Nf6, ECO B02-B05), Pirc (1.e4 d6, ECO B07-B09), dan Modern (1.e4 g6, ECO B06) — sengaja membiarkan Putih mendirikan pusat pion lebar agar menjadi target empuk serangan balik.',
    keyPrinciples: [
      'Di Pertahanan Alekhine (1.e4 Nf6 2.e5 Nd5), Hitam memancing pion e5, d4, bahkan c4 Putih maju terlalu jauh lalu langsung menggerogotinya dengan ...d6!.',
      'Di Pertahanan Pirc & Modern, Hitam membangun fianchetto ...g6 + ...Bg7 dan rokade cepat, lalu melancarkan dobrakan pusat ...c5 atau ...e5.',
      'Jangan pernah pasif terlalu lama: begitu Putih memiliki dua pion pusat (e4-d4), kamu WAJIB menguncangnya dengan ...c5, ...d6, atau ...e5.',
      'Jika bermain Putih melawan hipermodern, bangun pusat solid tetapi jangan terlampau rakus mengejar Kuda sampai perwiramu tertinggal pengembangan.',
    ],
    commonMistakes: [
      'Hitam di Alekhine lupa mendorong ...d6 tepat waktu sehingga Kuda d5 terus dikejar dan seluruh papan dikuasai Putih.',
      'Hitam di Pirc hanya memindahkan perwira di baris 7-8 tanpa dobrakan ...c5 atau ...e5, akhirnya tercekik oleh serangan f4-e5 atau Bh6.',
      'Putih terlalu berambisi mendorong c4-d4-e5-f4 tanpa rokade sehingga pusatnya runtuh oleh taktik ...dxe5 dan ...c5.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'b',
    demoSteps: [
      {
        uci: 'e2e4',
        san: 'e4',
        explanation: 'Putih menempati pusat e4.',
      },
      {
        uci: 'g8f6',
        san: 'Nf6',
        explanation: 'Pertahanan Alekhine! Menggoda Putih mendorong e5 sejak langkah kedua.',
        arrows: [{ from: 'f6', to: 'e4', color: 'blue' }],
      },
      {
        uci: 'e4e5',
        san: 'e5',
        explanation: 'Putih menerima tantangan dan mengusir Kuda dengan tempo.',
      },
      {
        uci: 'f6d5',
        san: 'Nd5',
        explanation: 'Kuda pindah ke pusat; pion e5 Putih kini jauh dari garis belakangnya.',
      },
      {
        uci: 'd2d4',
        san: 'd4',
        explanation: 'Putih memperkokoh pusatnya.',
      },
      {
        uci: 'd7d6',
        san: 'd6!',
        explanation: 'Langkah kunci hipermodern: langsung menyerang ujung tombak pion e5 Putih!',
        arrows: [{ from: 'd6', to: 'e5', color: 'green' }],
      },
      {
        uci: 'g1f3',
        san: 'Nf3',
        explanation: 'Variasi Modern Alekhine: Putih melindungi d4 dan e5 dengan pengembangan alami.',
      },
      {
        uci: 'c8g4',
        san: 'Bg4!',
        explanation: 'Mengepin Kuda f3 yang menjaga pion d4 dan e5 — tekanan tak langsung langsung terasa!',
        arrows: [{ from: 'g4', to: 'f3', color: 'blue' }],
      },
      {
        uci: 'f1e2',
        san: 'Be2',
        explanation: 'Putih melepas pin dan siap rokade.',
      },
      {
        uci: 'e7e6',
        san: 'e6',
        explanation: 'Membuka diagonal Gajah f8 dengan struktur super rapi.',
      },
      {
        uci: 'e1g1',
        san: 'O-O',
        explanation: 'Putih mengamankan Raja.',
      },
      {
        uci: 'f8e7',
        san: 'Be7',
        explanation: 'Hitam bersiap rokade pendek.',
      },
      {
        uci: 'c2c4',
        san: 'c4',
        explanation: 'Putih mengusir Kuda d5.',
      },
      {
        uci: 'd5b6',
        san: 'Nb6',
        explanation: 'Kuda mundur sambil menatap target pion c4 yang kini rentan.',
      },
      {
        uci: 'e5d6',
        san: 'exd6',
        explanation: 'Putih menukar pusat agar tidak kehilangan pion e5.',
      },
      {
        uci: 'c7d6',
        san: 'cxd6',
        explanation: 'Hitam memiliki pusat fleksibel, perwira aktif, dan permainan tandingan penuh melawan c4 dan d4.',
      },
    ],
    drills: [
      {
        id: 'drill-alekhine-undermine-e5',
        title: 'Bongkar Pusat Pion Alekhine (...d6 & ...Bg4)',
        prompt:
          'Putih sudah membangun pusat e5-d4 di Pertahanan Alekhine. Jangan bermain pasif! Segera tantang pion e5, lalu pin Kuda penjaga pusat Putih!',
        fen: 'rnbqkb1r/pppppppp/8/3nP3/3P4/8/PPP2PPP/RNBQKBNR b KQkq - 0 3',
        playerColor: 'b',
        solutionUci: ['d7d6', 'g1f3', 'c8g4'],
        hint: 'Serang e5 dengan 3...d6!, lalu setelah 4.Nf3 kembangkan Gajah ke g4 untuk mengepin penjaga d4/e5.',
        successExplanation:
          'Tepat! 3...d6! 4.Nf3 Bg4! adalah jantung Pertahanan Alekhine — pusat Putih langsung berada di bawah tekanan berlapis.',
        arrowsOnHint: [
          { from: 'd7', to: 'd6', color: 'green' },
          { from: 'c8', to: 'g4', color: 'amber' },
        ],
      },
      {
        id: 'drill-pirc-c5-counter',
        title: 'Serangan Balik Pusat di Pertahanan Pirc',
        prompt:
          'Di Pertahanan Pirc, kamu sudah menyelesaikan fianchetto Bg7 dan rokade. Kini saatnya menggempur pusat d4-e4 Putih! Dorong dobrakan ...c5, dan jika Putih memakan 7.dxc5, aktifkan Menterimu menyasar c5 dan mengepin Kuda c3!',
        fen: 'rnbq1rk1/ppp1ppbp/3p1np1/8/3PP3/2N2N2/PPP1BPPP/R1BQ1RK1 b - - 5 6',
        playerColor: 'b',
        solutionUci: ['c7c5', 'd4c5', 'd8a5'],
        acceptedFirstMovesUci: ['c7c5', 'e7e5', 'c8g4'],
        hint: 'Dobrak pusat dengan 6...c5! dan jika Putih menukar 7.dxc5, balas 7...Qa5! mengincar c5 sekaligus mengikat Kuda c3.',
        successExplanation:
          'Tajam! 6...c5! 7.dxc5 Qa5! (alternatif 6...e5 atau 6...Bg4 juga valid) membuktikan bahwa pusat Pirc bukan sekadar bertahan, melainkan siap menyerang balik kapan saja.',
        arrowsOnHint: [
          { from: 'c7', to: 'c5', color: 'green' },
          { from: 'd8', to: 'a5', color: 'amber' },
        ],
      },
    ],
  },
  {
    id: 'opening-surprise-weapons',
    category: 'opening',
    level: 'Lanjutan',
    order: 33,
    title: 'Senjata Kejutan & Gambit Tajam (Memakai & Membongkarnya)',
    subtitle: 'Gambit Budapest, Englund, Albin, Smith-Morra — taktik kejutan dan teknik membantahnya',
    estimatedMinutes: 10,
    summary:
      'Senjata kejutan pembukaan (sidelines & gambit seperti Budapest 1.d4 Nf6 2.c4 e5, Albin Countergambit, Smith-Morra, hingga jebakan cepat Englund) sering memutuskan partai di catur cepat dan daring. Modul ini mengajarkan dua sisi sekaligus: memanfaatkan motif taktis kejutan yang sahih dan membongkar gambit murahan dengan tenang.',
    keyPrinciples: [
      'Prinsip memakai senjata kejutan: kejutan hanya efektif bila diiringi pengembangan cepat dan target konkret (pin, file terbuka, petak lemah) — bukan sekadar berharap lawan blunder.',
      'Di Gambit Budapest (1.d4 Nf6 2.c4 e5 3.dxe5 Ng4), motif paling terkenal adalah pin di file-e (Qe7 mengikat pion e2) yang melahirkan skakmat tercekik ...Nd3# jika Putih rakus memakan Gajah b4.',
      'Prinsip membongkar gambit murahan (seperti Englund 1.d4 e5?!): JANGAN rakus melindungi semua pion; utamakan pengembangan cepat, keamanan Raja, dan siap mengembalikan 1 pion demi keunggulan posisi masif.',
      'Untuk menjelajahi ratusan variasi gambit & sideline lainnya (Albin, Smith-Morra, Danish, Stafford, Benko, Evans), gunakan pencarian Katalog 3.911 Jalur ECO di tab Explorer.',
    ],
    commonMistakes: [
      'Di Gambit Budapest, Putih serakah bermain 8.axb4?? saat pion e2 sedang terkena pin Menteri e7, langsung kalah oleh 8...Nd3# (skakmat tercekik!).',
      'Melawan Gambit Englund (1.d4 e5 2.dxe5 Nc6 3.Nf3 Qe7 4.Bf4 Qb4+ 5.Bd2 Qxb2), Putih panik bermain 6.Bc3?? yang langsung jatuh ke pin mematikan 6...Bb4!.',
      'Mengandalkan satu jebakan pembukaan secara berulang tanpa memahami rencana bila lawan menangkis dengan benar.',
    ],
    demoStartFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    demoOrientation: 'b',
    demoSteps: [
      {
        uci: 'd2d4',
        san: 'd4',
        explanation: 'Putih membuka dengan pion menteri.',
      },
      {
        uci: 'g8f6',
        san: 'Nf6',
        explanation: 'Hitam mengontrol e4.',
      },
      {
        uci: 'c2c4',
        san: 'c4',
        explanation: 'Putih memperluas pusat.',
      },
      {
        uci: 'e7e5',
        san: 'e5!?',
        explanation: 'Gambit Budapest (ECO A51-A52)! Senjata kejutan tajam yang langsung mengganggu ritme pemain 1.d4.',
        arrows: [{ from: 'e5', to: 'd4', color: 'blue' }],
      },
      {
        uci: 'd4e5',
        san: 'dxe5',
        explanation: 'Putih menerima pion gambit.',
      },
      {
        uci: 'f6g4',
        san: 'Ng4',
        explanation: 'Kuda langsung membidik kembali pion e5 dengan tempo.',
      },
      {
        uci: 'c1f4',
        san: 'Bf4',
        explanation: 'Putih mencoba mempertahankan pion e5 secara alami.',
      },
      {
        uci: 'b8c6',
        san: 'Nc6',
        explanation: 'Hitam menambah penyerang kedua pada e5.',
      },
      {
        uci: 'g1f3',
        san: 'Nf3',
        explanation: 'Putih melindungi e5 sekali lagi.',
      },
      {
        uci: 'f8b4',
        san: 'Bb4+',
        explanation: 'Skak pengganggu yang memaksa perwira Putih ke petak kurang ideal.',
        arrows: [{ from: 'b4', to: 'e1', color: 'blue' }],
      },
      {
        uci: 'b1d2',
        san: 'Nbd2',
        explanation: 'Menutup skak sambil menjaga fleksibilitas c3.',
      },
      {
        uci: 'd8e7',
        san: 'Qe7',
        explanation: 'Penyerang ketiga pada e5 — SEKALIGUS menyusun pin tersembunyi di file-e terhadap Raja e1!',
        arrows: [{ from: 'e7', to: 'e1', color: 'amber' }],
      },
      {
        uci: 'a2a3',
        san: 'a3',
        explanation: 'Putih menyerang Gajah b4 dengan harapan memaksanya mundur.',
      },
      {
        uci: 'g4e5',
        san: 'Ngxe5!',
        explanation: 'Jebakan terkenal Gambit Budapest! Hitam "membiarkan" Gajah b4 dimakan — padahal 8.axb4?? langsung skakmat oleh 8...Nd3#!',
        arrows: [{ from: 'e5', to: 'd3', color: 'amber' }],
      },
      {
        uci: 'f3e5',
        san: 'Nxe5!',
        explanation: 'Cara tenang membantah jebakan: jangan rakus memakan b4! Tukar dulu Kuda e5 yang berbahaya.',
        arrows: [{ from: 'f3', to: 'e5', color: 'green' }],
      },
      {
        uci: 'c6e5',
        san: 'Nxe5',
        explanation: 'Hitam merebut balik, ancaman Nd3# masih ada bila Putih ceroboh.',
      },
      {
        uci: 'e2e3',
        san: 'e3!',
        explanation: 'Putih menutup file-e, membebaskan Gajah f1, dan menyingkirkan seluruh ancaman skakmat.',
      },
      {
        uci: 'b4d2',
        san: 'Bxd2+',
        explanation: 'Hitam menukar Gajahnya.',
      },
      {
        uci: 'd1d2',
        san: 'Qxd2',
        explanation: 'Putih keluar dari badai kejutan dengan sepasang Gajah dan posisi lebih nyaman.',
      },
    ],
    drills: [
      {
        id: 'drill-surprise-budapest-mate',
        title: 'Skakmat Tercekik Gambit Budapest',
        prompt:
          'Putih baru saja jatuh ke jebakan keserakahan 8.axb4?? tanpa menyadari pion e2 sedang terpin oleh Menteri Hitam di e7. Selesaikan partai dalam 1 langkah skakmat!',
        fen: 'r1b1k2r/ppppqppp/2n5/4n3/1PP2B2/5N2/1P1NPPPP/R2QKB1R b KQkq - 0 8',
        playerColor: 'b',
        solutionUci: ['e5d3'],
        hint: 'Pion e2 tidak bisa menangkap karena Raja e1 akan terkena skak Menteri e7! Cari petak lompatan Kuda yang memberi skakmat tercekik.',
        successExplanation:
          'Skakmat tercekik klasik 8...Nd3#! Raja Putih terkepung perwiranya sendiri dan pion e2 lumpuh akibat pin Menteri e7.',
        arrowsOnHint: [
          { from: 'e5', to: 'd3', color: 'green' },
          { from: 'e7', to: 'e1', color: 'amber' },
        ],
      },
      {
        id: 'drill-surprise-refute-englund',
        title: 'Bongkar Jebakan Gambit Englund (Bukan 6.Bc3??!)',
        prompt:
          'Hitam memainkan jebakan Gambit Englund dan baru saja serakah memakan 5...Qxb2. JANGAN bermain 6.Bc3?? (kalah karena 6...Bb4!). Kembangkan Kuda untuk melindungi a1 secara tak langsung, lalu usir Menteri Hitam dengan Benteng!',
        fen: 'r1b1kbnr/pppp1ppp/2n5/4P3/8/5N2/PqPBPPPP/RN1QKB1R w KQkq - 0 6',
        playerColor: 'w',
        solutionUci: ['b1c3', 'f8b4', 'a1b1'],
        hint: 'Kembangkan 6.Nc3! (bukan Bc3). Setelah 6...Bb4, serang Menteri Hitam dengan 7.Rb1! — Menteri Hitam terdesak dan Putih unggul jauh dalam pengembangan.',
        successExplanation:
          'Bantahan sempurna! 6.Nc3! Bb4 7.Rb1! Qa3 8.Rb3 membuat Menteri Hitam terkejar sementara Putih unggul tiga tempo pengembangan sekaligus membuktikan mengapa gambit murahan selalu runtuh terhadap pengembangan tenang.',
        arrowsOnHint: [
          { from: 'b1', to: 'c3', color: 'green' },
          { from: 'a1', to: 'b1', color: 'amber' },
        ],
      },
    ],
  },
];
