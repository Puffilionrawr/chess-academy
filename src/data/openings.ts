import ecoBookRaw from './ecoBookData.json';

export interface OpeningEntry {
  eco: string;
  name: string;
  indonesianName: string;
  /** Space-separated SAN moves from start position */
  moves: string;
  idea: string;
}

/**
 * Curated opening book covering fundamental to master-level openings.
 * Ordered cleanly; longest prefix match wins during detection.
 */
export const OPENING_BOOK: OpeningEntry[] = [
  // Open Games (1. e4 e5)
  {
    eco: 'C20',
    name: "King's Pawn Game",
    indonesianName: 'Pembukaan Pion Raja',
    moves: 'e4 e5',
    idea: 'Kedua pihak langsung memperebutkan petak pusat d4/d5 dan membuka diagonal Gajah serta Menteri.',
  },
  {
    eco: 'C23',
    name: "Bishop's Opening",
    indonesianName: 'Pembukaan Gajah',
    moves: 'e4 e5 Bc4',
    idea: 'Putih langsung membidik petak lemah f7 sambil menjaga fleksibilitas pion f.',
  },
  {
    eco: 'C25',
    name: 'Vienna Game',
    indonesianName: 'Permainan Wina',
    moves: 'e4 e5 Nc3',
    idea: 'Putih melindungi pion e4 secara fleksibel dan menyiapkan dorongan agresif f4.',
  },
  {
    eco: 'C30',
    name: "King's Gambit",
    indonesianName: 'Gambit Raja',
    moves: 'e4 e5 f4',
    idea: 'Putih mengorbankan pion sayap untuk membongkar pusat dan membuka file-f guna serangan cepat.',
  },
  {
    eco: 'C41',
    name: 'Philidor Defense',
    indonesianName: 'Pertahanan Philidor',
    moves: 'e4 e5 Nf3 d6',
    idea: 'Hitam menjaga e5 dengan solid tetapi agak membatasi ruang gerak Gajah petak gelap.',
  },
  {
    eco: 'C42',
    name: "Petrov's Defense",
    indonesianName: 'Pertahanan Petrov (Rusia)',
    moves: 'e4 e5 Nf3 Nf6',
    idea: 'Hitam memilih serangan balik simetris ke pion e4 alih-alih bertahan pasif.',
  },
  {
    eco: 'C44',
    name: 'Scotch Game',
    indonesianName: 'Permainan Skotlandia',
    moves: 'e4 e5 Nf3 Nc6 d4',
    idea: 'Putih segera membuka pusat untuk mendapatkan ruang dan permainan perwira aktif.',
  },
  {
    eco: 'C45',
    name: 'Scotch Game: Classical',
    indonesianName: 'Permainan Skotlandia Klasik',
    moves: 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4',
    idea: 'Pusat sudah terbuka; Putih unggul ruang sedangkan Hitam mencari aktivitas perwira cepat.',
  },
  {
    eco: 'C47',
    name: 'Four Knights Game',
    indonesianName: 'Permainan Empat Kuda',
    moves: 'e4 e5 Nf3 Nc6 Nc3 Nf6',
    idea: 'Pengembangan klasik simetris yang menekankan prinsip dasar pembukaan dan keamanan raja.',
  },
  {
    eco: 'C50',
    name: 'Italian Game',
    indonesianName: 'Pembukaan Italia',
    moves: 'e4 e5 Nf3 Nc6 Bc4',
    idea: 'Putih mengincar petak lemah f7 dan bersiap membangun pusat kuat dengan c3 dan d4.',
  },
  {
    eco: 'C50',
    name: 'Italian Game: Giuoco Piano',
    indonesianName: 'Pembukaan Italia (Giuoco Piano)',
    moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5',
    idea: 'Pertarungan klasik di pusat; Putih biasanya memainkan c3 dan d3/d4 sementara kedua pihak segera rokade.',
  },
  {
    eco: 'C53',
    name: 'Italian Game: Giuoco Pianissimo',
    indonesianName: 'Giuoco Pianissimo (Permainan Tenang)',
    moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3',
    idea: 'Struktur manuver strategis jangka panjang yang populer di level grandmaster modern.',
  },
  {
    eco: 'C51',
    name: 'Evans Gambit',
    indonesianName: 'Gambit Evans',
    moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4',
    idea: 'Putih mengorbankan pion sayap untuk membangun pusat pion c3-d4 dengan tempo cepat.',
  },
  {
    eco: 'C55',
    name: 'Two Knights Defense',
    indonesianName: 'Pertahanan Dua Kuda',
    moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6',
    idea: 'Hitam langsung menyerang e4 untuk mencegah Putih membangun pusat dengan nyaman.',
  },
  {
    eco: 'C57',
    name: 'Fried Liver / Knight Attack',
    indonesianName: 'Serangan Kuda Ng5 (Jalur Fried Liver)',
    moves: 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5',
    idea: 'Serangan tajam ke f7; Hitam wajib tahu respons akurat d5 exd5 Na5! (bukan Nxd5?).',
  },
  {
    eco: 'C60',
    name: 'Ruy Lopez (Spanish Opening)',
    indonesianName: 'Pembukaan Spanyol (Ruy Lopez)',
    moves: 'e4 e5 Nf3 Nc6 Bb5',
    idea: 'Putih menekan kuda c6 yang menjaga pusat e5 untuk menciptakan tekanan jangka panjang.',
  },
  {
    eco: 'C65',
    name: 'Ruy Lopez: Berlin Defense',
    indonesianName: 'Ruy Lopez: Pertahanan Berlin',
    moves: 'e4 e5 Nf3 Nc6 Bb5 Nf6',
    idea: 'Pertahanan ultra-solid pilihan juara dunia yang sering mengarah ke endgame teknis.',
  },
  {
    eco: 'C70',
    name: 'Ruy Lopez: Morphy Defense',
    indonesianName: 'Ruy Lopez: Pertahanan Morphy',
    moves: 'e4 e5 Nf3 Nc6 Bb5 a6',
    idea: 'Hitam langsung mempertanyakan Gajah Putih untuk memperoleh ruang di sayap menteri.',
  },
  {
    eco: 'C78',
    name: 'Ruy Lopez: Closed / Morphy',
    indonesianName: 'Ruy Lopez: Jalur Utama Morphy',
    moves: 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O',
    idea: 'Pertarungan strategis kaya manuver: Putih menargetkan c3-d4, Hitam mengincar b5 dan kontra di pusat.',
  },

  // Semi-Open Games (1. e4 other)
  {
    eco: 'B01',
    name: 'Scandinavian Defense',
    indonesianName: 'Pertahanan Skandinavia',
    moves: 'e4 d5',
    idea: 'Hitam langsung menantang pion e4 sejak langkah pertama untuk struktur padat setelah exd5.',
  },
  {
    eco: 'B02',
    name: "Alekhine's Defense",
    indonesianName: 'Pertahanan Alekhine',
    moves: 'e4 Nf6',
    idea: 'Konsep hipermodern: memancing pion Putih maju terlalu jauh agar nanti bisa diserang.',
  },
  {
    eco: 'B06',
    name: 'Modern Defense',
    indonesianName: 'Pertahanan Modern',
    moves: 'e4 g6',
    idea: 'Hitam mengembangkan Gajah fianchetto di g7 untuk mengendalikan pusat dari jarak jauh.',
  },
  {
    eco: 'B07',
    name: 'Pirc Defense',
    indonesianName: 'Pertahanan Pirc',
    moves: 'e4 d6 d4 Nf6 Nc3 g6',
    idea: 'Pertahanan hipermodern yang tajam; Hitam membiarkan Putih membangun pusat lalu menghantamnya dengan c5/e5.',
  },
  {
    eco: 'B10',
    name: 'Caro-Kann Defense',
    indonesianName: 'Pertahanan Caro-Kann',
    moves: 'e4 c6',
    idea: 'Hitam menyiapkan dorongan d5 yang solid tanpa mengurung Gajah petak terang c8.',
  },
  {
    eco: 'B12',
    name: 'Caro-Kann: Advance Variation',
    indonesianName: 'Caro-Kann: Variasi Maju (Advance)',
    moves: 'e4 c6 d4 d5 e5',
    idea: 'Putih mengambil ruang; Hitam mengeluarkan Gajah ke f5 dan menyerang rantai pion dengan c5.',
  },
  {
    eco: 'B13',
    name: 'Caro-Kann: Exchange Variation',
    indonesianName: 'Caro-Kann: Variasi Pertukaran',
    moves: 'e4 c6 d4 d5 exd5 cxd5',
    idea: 'Struktur Karlsbad yang jelas; Putih mengincar serangan minoritas atau aktivitas pusat.',
  },
  {
    eco: 'B15',
    name: 'Caro-Kann: Classical / Main Line',
    indonesianName: 'Caro-Kann: Jalur Utama',
    moves: 'e4 c6 d4 d5 Nc3 dxe4 Nxe4',
    idea: 'Struktur sehat untuk Hitam; duel klasik antara keunggulan ruang Putih vs struktur kokoh Hitam.',
  },
  {
    eco: 'B20',
    name: 'Sicilian Defense',
    indonesianName: 'Pertahanan Sisilia',
    moves: 'e4 c5',
    idea: 'Respons paling ambisius melawan 1.e4: menciptakan ketidakseimbangan asimetris dan kendali d4.',
  },
  {
    eco: 'B22',
    name: 'Sicilian Defense: Alapin',
    indonesianName: 'Sisilia: Variasi Alapin',
    moves: 'e4 c5 c3',
    idea: 'Putih berencana membangun pusat ideal d4 tanpa masuk teori tajam Sisilia Terbuka.',
  },
  {
    eco: 'B23',
    name: 'Sicilian Defense: Closed',
    indonesianName: 'Sisilia Tertutup (Closed Sicilian)',
    moves: 'e4 c5 Nc3',
    idea: 'Putih menghindari bentrokan awal di d4 dan menyiapkan serangan sayap raja dengan fianchetto g3.',
  },
  {
    eco: 'B30',
    name: 'Sicilian Defense: Rossolimo / Old Sicilian',
    indonesianName: 'Sisilia Klasik (2...Nc6)',
    moves: 'e4 c5 Nf3 Nc6',
    idea: 'Hitam mengontrol d4 dengan kuda dan menjaga fleksibilitas struktur e5 atau g6.',
  },
  {
    eco: 'B50',
    name: 'Sicilian Defense: Open (2...d6)',
    indonesianName: 'Sisilia Terbuka (2...d6)',
    moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4',
    idea: 'Pertempuran tajam: Putih unggul pengembangan, Hitam punya file-c semi-terbuka dan mayoritas pion pusat.',
  },
  {
    eco: 'B70',
    name: 'Sicilian Defense: Dragon',
    indonesianName: 'Sisilia: Variasi Naga (Dragon)',
    moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6',
    idea: 'Gajah Hitam di g7 menembak diagonal panjang; sering berujung balapan serangan rokade berlawanan.',
  },
  {
    eco: 'B90',
    name: 'Sicilian Defense: Najdorf',
    indonesianName: 'Sisilia: Variasi Najdorf',
    moves: 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6',
    idea: 'Raja pertahanan Sisilia: a6 mencegah Bb5/Nb5 dan menyiapkan ekspansi b5 serta kontrol e5.',
  },
  {
    eco: 'C00',
    name: 'French Defense',
    indonesianName: 'Pertahanan Prancis',
    moves: 'e4 e6',
    idea: 'Hitam menyiapkan d5 dengan dukungan penuh untuk menyerang balik rantai pion Putih.',
  },
  {
    eco: 'C02',
    name: 'French Defense: Advance',
    indonesianName: 'Prancis: Variasi Maju (Advance)',
    moves: 'e4 e6 d4 d5 e5',
    idea: 'Rantai pion terkunci; Hitam wajib segera menggempur pangkal rantai d4 dengan c5 dan Qb6.',
  },
  {
    eco: 'C01',
    name: 'French Defense: Exchange',
    indonesianName: 'Prancis: Variasi Pertukaran',
    moves: 'e4 e6 d4 d5 exd5 exd5',
    idea: 'Posisi simetris terbuka dengan file-e bebas; pertarungan presisi pengembangan perwira.',
  },
  {
    eco: 'C11',
    name: 'French Defense: Classical',
    indonesianName: 'Prancis: Variasi Klasik',
    moves: 'e4 e6 d4 d5 Nc3 Nf6',
    idea: 'Ketegangan pusat tinggi; Putih memilih antara Bg5 atau e5.',
  },

  // Queen's Pawn & Closed Games (1. d4)
  {
    eco: 'D00',
    name: "Queen's Pawn Game",
    indonesianName: 'Pembukaan Pion Menteri',
    moves: 'd4 d5',
    idea: 'Struktur posisional kokoh; pion d4 langsung terlindungi oleh Menteri.',
  },
  {
    eco: 'D02',
    name: 'London System',
    indonesianName: 'Sistem London',
    moves: 'd4 d5 Nf3 Nf6 Bf4',
    idea: 'Sistem solid dan terstruktur: Putih membangun piramida pion c3-d4-e3 dengan Gajah aktif di luar rantai.',
  },
  {
    eco: 'D00',
    name: 'London System (2. Bf4)',
    indonesianName: 'Sistem London',
    moves: 'd4 d5 Bf4',
    idea: 'Sistem praktis dengan struktur piramida pion yang konsisten dan risiko taktis awal yang rendah.',
  },
  {
    eco: 'D06',
    name: "Queen's Gambit",
    indonesianName: 'Gambit Menteri',
    moves: 'd4 d5 c4',
    idea: 'Putih menawarkan pion sayap c4 untuk mengalihkan pion pusat d5 dan merebut dominasi pusat.',
  },
  {
    eco: 'D10',
    name: 'Slav Defense',
    indonesianName: 'Pertahanan Slavia',
    moves: 'd4 d5 c4 c6',
    idea: 'Hitam menjaga d5 dengan c6 agar Gajah c8 tetap bebas keluar sebelum e6.',
  },
  {
    eco: 'D20',
    name: "Queen's Gambit Accepted",
    indonesianName: 'Gambit Menteri Diterima (QGA)',
    moves: 'd4 d5 c4 dxc4',
    idea: 'Hitam melepaskan pusat sementara untuk pengembangan bebas dan serangan balik dengan c5.',
  },
  {
    eco: 'D30',
    name: "Queen's Gambit Declined",
    indonesianName: 'Gambit Menteri Ditolak (QGD)',
    moves: 'd4 d5 c4 e6',
    idea: 'Salah satu pertahanan paling kokoh dalam sejarah catur; Hitam mempertahankan titik kuat d5.',
  },
  {
    eco: 'D35',
    name: 'QGD: Exchange Variation',
    indonesianName: 'QGD: Variasi Pertukaran',
    moves: 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5',
    idea: 'Putih menciptakan struktur Karlsbad untuk serangan minoritas (b4-b5) di sayap menteri.',
  },
  {
    eco: 'E00',
    name: 'Catalan Opening',
    indonesianName: 'Pembukaan Catalan',
    moves: 'd4 Nf6 c4 e6 g3',
    idea: 'Kombinasi Gambit Menteri dan fianchetto Gajah g2 untuk tekanan jangka panjang di diagonal terang.',
  },

  // Indian Defenses (1. d4 Nf6)
  {
    eco: 'A45',
    name: 'Indian Defense',
    indonesianName: 'Pertahanan India',
    moves: 'd4 Nf6',
    idea: 'Hitam mencegah 2.e4 secara fleksibel dengan perwira sebelum berkomitmen pada struktur pion.',
  },
  {
    eco: 'E20',
    name: 'Nimzo-Indian Defense',
    indonesianName: 'Pertahanan Nimzo-India',
    moves: 'd4 Nf6 c4 e6 Nc3 Bb4',
    idea: 'Hitam memaku kuda c3 untuk menguasai petak e4 dan siap merusak struktur pion Putih.',
  },
  {
    eco: 'E12',
    name: "Queen's Indian Defense",
    indonesianName: 'Pertahanan India Menteri',
    moves: 'd4 Nf6 c4 e6 Nf3 b6',
    idea: 'Hitam mengontrol petak pusat e4 dan d5 melalui fianchetto Gajah di b7.',
  },
  {
    eco: 'E60',
    name: "King's Indian Defense",
    indonesianName: 'Pertahanan India Raja (KID)',
    moves: 'd4 Nf6 c4 g6',
    idea: 'Hitam menyerahkan pusat sementara lalu melancarkan serangan balik eksplosif dengan e5/f5 atau c5.',
  },
  {
    eco: 'E61',
    name: "King's Indian Defense: Main Structure",
    indonesianName: 'Pertahanan India Raja: Jalur Utama',
    moves: 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6',
    idea: 'Bentrok klasik antara keunggulan ruang pusat Putih vs serangan sayap raja Hitam.',
  },
  {
    eco: 'D80',
    name: 'Grünfeld Defense',
    indonesianName: 'Pertahanan Grünfeld',
    moves: 'd4 Nf6 c4 g6 Nc3 d5',
    idea: 'Strategi dinamis: Hitam membiarkan Putih punya pusat pion besar lalu menggempur d4 dari jarak jauh.',
  },
  {
    eco: 'A60',
    name: 'Benoni Defense',
    indonesianName: 'Pertahanan Benoni',
    moves: 'd4 Nf6 c4 c5 d5',
    idea: 'Struktur asimetris tajam; Hitam mengejar mayoritas sayap menteri (b5) dan tekanan di diagonal gelap.',
  },
  {
    eco: 'A80',
    name: 'Dutch Defense',
    indonesianName: 'Pertahanan Belanda',
    moves: 'd4 f5',
    idea: 'Hitam langsung menguasai petak e4 dan menyiapkan serangan sayap raja, dengan risiko diagonal e8-h5.',
  },

  // Flank Openings
  {
    eco: 'A10',
    name: 'English Opening',
    indonesianName: 'Pembukaan Inggris',
    moves: 'c4',
    idea: 'Putih mengendalikan petak pusat d5 dari sayap, sering bertransposisi ke struktur Sisilia terbalik.',
  },
  {
    eco: 'A20',
    name: 'English Opening: Reversed Sicilian',
    indonesianName: 'Pembukaan Inggris (Sisilia Terbalik)',
    moves: 'c4 e5',
    idea: 'Putih bermain struktur Sisilia dengan keunggulan satu tempo ekstra.',
  },
  {
    eco: 'A04',
    name: 'Réti Opening',
    indonesianName: 'Pembukaan Réti',
    moves: 'Nf3',
    idea: 'Pembukaan hipermodern super fleksibel yang menahan komitmen pion pusat hingga niat lawan jelas.',
  },
  {
    eco: 'A09',
    name: 'Réti Opening: Main Line',
    indonesianName: 'Pembukaan Réti (1.Nf3 d5 2.c4)',
    moves: 'Nf3 d5 c4',
    idea: 'Putih langsung mengikis pusat pion Hitam dari sayap sambil menjaga pengembangan cepat.',
  },
];

/**
 * Deterministic 64-bit FNV-1a hash of the first 4 FEN fields (placement, turn, castling, ep).
 * Matches scripts/build-eco-book.ts so transposition lookup runs in O(1) without replaying games.
 */
export function hashNormalizedFen(fullFen: string): string {
  const norm = fullFen.split(' ').slice(0, 4).join(' ');
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < norm.length; i++) {
    hash ^= BigInt(norm.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(36);
}

const FAMILY_TRANSLATIONS_ID: Array<[RegExp, string]> = [
  [/^Sicilian Defense/i, 'Pertahanan Sisilia'],
  [/^French Defense/i, 'Pertahanan Prancis'],
  [/^Caro-Kann Defense/i, 'Pertahanan Caro-Kann'],
  [/^Scandinavian Defense/i, 'Pertahanan Skandinavia'],
  [/^Ruy Lopez/i, 'Pembukaan Spanyol (Ruy Lopez)'],
  [/^Italian Game/i, 'Pembukaan Italia'],
  [/^Queen's Gambit Declined/i, 'Gambit Menteri Ditolak (QGD)'],
  [/^Queen's Gambit Accepted/i, 'Gambit Menteri Diterima (QGA)'],
  [/^Queen's Gambit/i, 'Gambit Menteri'],
  [/^King's Gambit/i, 'Gambit Raja'],
  [/^King's Indian Defense/i, 'Pertahanan India Raja (KID)'],
  [/^Queen's Indian Defense/i, 'Pertahanan India Menteri'],
  [/^Nimzo-Indian Defense/i, 'Pertahanan Nimzo-India'],
  [/^Grünfeld Defense/i, 'Pertahanan Grünfeld'],
  [/^Slav Defense/i, 'Pertahanan Slavia'],
  [/^Semi-Slav Defense/i, 'Pertahanan Semi-Slavia'],
  [/^London System/i, 'Sistem London'],
  [/^Scotch Game/i, 'Permainan Skotlandia'],
  [/^Petrov's Defense/i, 'Pertahanan Petrov'],
  [/^Philidor Defense/i, 'Pertahanan Philidor'],
  [/^Vienna Game/i, 'Permainan Wina'],
  [/^Four Knights Game/i, 'Permainan Empat Kuda'],
  [/^English Opening/i, 'Pembukaan Inggris'],
  [/^Réti Opening/i, 'Pembukaan Réti'],
  [/^Dutch Defense/i, 'Pertahanan Belanda'],
  [/^Benoni Defense/i, 'Pertahanan Benoni'],
  [/^Catalan Opening/i, 'Pembukaan Catalan'],
  [/^Alekhine Defense/i, 'Pertahanan Alekhine'],
  [/^Pirc Defense/i, 'Pertahanan Pirc'],
  [/^Modern Defense/i, 'Pertahanan Modern'],
  [/^Indian Defense/i, 'Pertahanan India'],
  [/^Queen's Pawn Game/i, 'Pembukaan Pion Menteri'],
  [/^King's Pawn Game/i, 'Pembukaan Pion Raja'],
  [/^Bishop's Opening/i, 'Pembukaan Gajah'],
];

function translateOpeningNameToId(englishName: string): string {
  for (const [pattern, labelId] of FAMILY_TRANSLATIONS_ID) {
    if (pattern.test(englishName)) {
      return englishName.replace(pattern, labelId);
    }
  }
  return englishName;
}

function defaultIdeaForEco(eco: string, name: string): string {
  const vol = eco[0]?.toUpperCase();
  if (vol === 'A') {
    return `Jalur teori pembukaan sayap / tidak reguler (${eco}: ${name}). Fokus pada pengembangan harmonis dan kendali pusat tidak langsung.`;
  }
  if (vol === 'B') {
    return `Jalur teori semi-terbuka melawan 1.e4 (${eco}: ${name}). Ciptakan ketidakseimbangan struktur dan serangan balik aktif di pusat.`;
  }
  if (vol === 'C') {
    return `Jalur teori permainan terbuka / Prancis (${eco}: ${name}). Utamakan tempo pengembangan cepat, kontrol pusat, dan keamanan raja.`;
  }
  if (vol === 'D') {
    return `Jalur teori permainan tertutup 1.d4 d5 / Grünfeld (${eco}: ${name}). Perhatikan struktur pion pusat dan aktivitas perwira ringan.`;
  }
  if (vol === 'E') {
    return `Jalur teori Pertahanan India / Catalan (${eco}: ${name}). Seimbangkan kontrol petak pusat dengan rencana jangka panjang di sayap.`;
  }
  return `Jalur pembukaan teori standar ECO (${eco}: ${name}).`;
}

interface TrieNode {
  children: Map<string, TrieNode>;
  entry?: OpeningEntry;
  /** Number of distinct ECO lines passing through this node (popularity proxy for offline Explorer) */
  subtreeCount: number;
}

interface SearchableEcoEntry {
  entry: OpeningEntry;
  ecoLow: string;
  nameLow: string;
  idLow: string;
  combined: string;
  plyLen: number;
  isCurated: boolean;
}

interface EcoBookIndex {
  root: TrieNode;
  allEntries: OpeningEntry[];
  searchableEntries: SearchableEcoEntry[];
  positionHashes: Set<string>;
  terminalFenMap: Map<string, OpeningEntry>;
  curatedByMoves: Map<string, OpeningEntry>;
}

let cachedIndex: EcoBookIndex | null = null;

function createTrieNode(): TrieNode {
  return { children: new Map(), subtreeCount: 0 };
}

function insertIntoTrie(root: TrieNode, entry: OpeningEntry, preferOverwrite: boolean): void {
  const tokens = entry.moves.split(' ');
  let node = root;
  node.subtreeCount += 1;
  for (const token of tokens) {
    let child = node.children.get(token);
    if (!child) {
      child = createTrieNode();
      node.children.set(token, child);
    }
    child.subtreeCount += 1;
    node = child;
  }
  if (!node.entry || preferOverwrite) {
    node.entry = entry;
  }
}

function findCuratedAncestorIdea(
  tokens: string[],
  curatedByMoves: Map<string, OpeningEntry>
): string | null {
  let prefix = '';
  let bestIdea: string | null = null;
  for (let i = 0; i < tokens.length; i++) {
    prefix = i === 0 ? tokens[i] : `${prefix} ${tokens[i]}`;
    const hit = curatedByMoves.get(prefix);
    if (hit) {
      bestIdea = hit.idea;
    }
  }
  return bestIdea;
}

function getEcoIndex(): EcoBookIndex {
  if (cachedIndex) return cachedIndex;

  const root = createTrieNode();
  const curatedByMoves = new Map<string, OpeningEntry>();
  for (const c of OPENING_BOOK) {
    curatedByMoves.set(c.moves, c);
  }

  const rawLines = ecoBookRaw.entriesTsv.split('\n');
  const allEntries: OpeningEntry[] = [];
  const insertedMoves = new Set<string>();

  for (const line of rawLines) {
    if (!line) continue;
    const [eco, name, moves] = line.split('\t');
    if (!eco || !name || !moves) continue;

    const curatedExact = curatedByMoves.get(moves);
    let entry: OpeningEntry;
    if (curatedExact) {
      entry = curatedExact;
    } else {
      const tokens = moves.split(' ');
      const ancestorIdea = findCuratedAncestorIdea(tokens, curatedByMoves);
      entry = {
        eco,
        name,
        indonesianName: translateOpeningNameToId(name),
        moves,
        idea: ancestorIdea ?? defaultIdeaForEco(eco, name),
      };
    }

    allEntries.push(entry);
    insertedMoves.add(moves);
    insertIntoTrie(root, entry, false);
  }

  // Insert curated entries not already present in TSV without double-counting subtreeCount
  for (const curated of OPENING_BOOK) {
    if (!insertedMoves.has(curated.moves)) {
      insertIntoTrie(root, curated, true);
    }
  }

  const searchableEntries: SearchableEcoEntry[] = allEntries.map((entry) => {
    const ecoLow = entry.eco.toLowerCase();
    const nameLow = entry.name.toLowerCase();
    const idLow = entry.indonesianName.toLowerCase();
    const movesLow = entry.moves.toLowerCase();
    return {
      entry,
      ecoLow,
      nameLow,
      idLow,
      combined: `${ecoLow} ${nameLow} ${idLow} ${movesLow}`,
      plyLen: entry.moves.split(' ').length,
      isCurated: curatedByMoves.has(entry.moves),
    };
  });

  const positionHashes = new Set<string>();
  const terminalFenMap = new Map<string, OpeningEntry>();

  if (ecoBookRaw.terminalMapStr) {
    const pairs = ecoBookRaw.terminalMapStr.split('|');
    for (const pair of pairs) {
      const sep = pair.indexOf(':');
      if (sep === -1) continue;
      const hash = pair.slice(0, sep);
      const idx = parseInt(pair.slice(sep + 1), 10);
      positionHashes.add(hash);
      const entry = allEntries[idx];
      if (entry) {
        terminalFenMap.set(hash, entry);
      }
    }
  }

  if (ecoBookRaw.extraHashesStr) {
    const extras = ecoBookRaw.extraHashesStr.split('|');
    for (const hash of extras) {
      if (hash) positionHashes.add(hash);
    }
  }

  cachedIndex = {
    root,
    allEntries,
    searchableEntries,
    positionHashes,
    terminalFenMap,
    curatedByMoves,
  };
  return cachedIndex;
}

/**
 * Matches the longest known opening prefix across all 3,865+ ECO lines (O(ply) via SAN Trie),
 * plus O(1) transposition lookup via normalized FEN when `currentFen` is provided.
 */
export function detectOpening(
  sanHistory: string[],
  currentFen?: string
): { entry: OpeningEntry; matchedPly: number } | null {
  if (sanHistory.length === 0) return null;

  const idx = getEcoIndex();
  let node: TrieNode | undefined = idx.root;
  let bestMatch: { entry: OpeningEntry; matchedPly: number } | null = null;

  for (let i = 0; i < sanHistory.length; i++) {
    node = node.children.get(sanHistory[i]);
    if (!node) break;
    if (node.entry) {
      bestMatch = { entry: node.entry, matchedPly: i + 1 };
    }
  }

  // Transposition check: if current position matches a deeper named ECO position via another move order
  if (currentFen && sanHistory.length <= 26) {
    const fenEntry = idx.terminalFenMap.get(hashNormalizedFen(currentFen));
    if (fenEntry && (!bestMatch || sanHistory.length >= bestMatch.matchedPly)) {
      return { entry: fenEntry, matchedPly: sanHistory.length };
    }
  }

  return bestMatch;
}

/**
 * Checks whether the current move is still inside established opening theory across
 * all 3,865+ ECO lines (A00-E99) — supporting both exact move orders AND transpositions!
 */
export function isMoveInOpeningBook(sanHistory: string[], currentFen?: string): boolean {
  if (sanHistory.length === 0) return false;
  const idx = getEcoIndex();

  // 1. Exact move-order prefix check in SAN Trie (O(ply))
  let node: TrieNode | undefined = idx.root;
  let exactPrefixHit = true;
  for (let i = 0; i < sanHistory.length; i++) {
    node = node.children.get(sanHistory[i]);
    if (!node) {
      exactPrefixHit = false;
      break;
    }
  }
  if (exactPrefixHit) return true;

  // 2. Transposition check via normalized 4-field FEN hash (O(1))
  if (currentFen && sanHistory.length <= 24) {
    return idx.positionHashes.has(hashNormalizedFen(currentFen));
  }

  return false;
}

/**
 * Returns known theoretical continuations from the current move sequence using the 3,865-line Trie,
 * ranked by the number of ECO variations branching from each move.
 */
export function getOfflineBookContinuations(
  sanHistory: string[]
): Array<{ san: string; weight: number }> {
  const idx = getEcoIndex();
  let node: TrieNode | undefined = idx.root;
  for (const san of sanHistory) {
    node = node.children.get(san);
    if (!node) return [];
  }

  const results: Array<{ san: string; weight: number }> = [];
  for (const [san, child] of node.children.entries()) {
    results.push({ san, weight: child.subtreeCount });
  }
  results.sort((a, b) => b.weight - a.weight);
  return results;
}

export function getOpeningBookStats(): {
  totalLines: number;
  curatedIndonesianLines: number;
  uniquePositions: number;
} {
  const idx = getEcoIndex();
  return {
    totalLines: idx.allEntries.length,
    curatedIndonesianLines: OPENING_BOOK.length,
    uniquePositions: idx.positionHashes.size,
  };
}

export type EcoVolumeFilter = 'all' | 'A' | 'B' | 'C' | 'D' | 'E';

/**
 * Searches across all 3,911+ verified ECO opening lines by ECO code, English/Indonesian name,
 * or SAN move sequence, ranked so exact ECO matches and canonical lines appear first.
 */
export function searchEcoOpenings(
  rawQuery: string,
  volume: EcoVolumeFilter = 'all',
  limit = 24
): OpeningEntry[] {
  const idx = getEcoIndex();
  const q = rawQuery.trim().toLowerCase();
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];

  const scored: Array<{ entry: OpeningEntry; score: number }> = [];

  for (const item of idx.searchableEntries) {
    const { entry, ecoLow, nameLow, idLow, combined, plyLen, isCurated } = item;
    if (volume !== 'all' && !entry.eco.startsWith(volume)) continue;

    if (tokens.length === 0) {
      // When browsing by volume without a search term, prioritize curated & shorter canonical entries
      scored.push({ entry, score: (isCurated ? 100 : 0) - plyLen });
      continue;
    }

    let allMatch = true;
    for (const tok of tokens) {
      if (!combined.includes(tok)) {
        allMatch = false;
        break;
      }
    }
    if (!allMatch) continue;

    let score = 0;
    if (ecoLow === q) score += 200;
    else if (ecoLow.startsWith(q)) score += 120;
    if (nameLow.startsWith(q) || idLow.startsWith(q)) score += 90;
    if (isCurated) score += 45;
    // Prefer cleaner canonical depth (4-10 plies) over ultra-obscure 1-move or 20-ply lines
    score -= Math.abs(plyLen - 6) * 1.5;

    scored.push({ entry, score });
  }

  scored.sort((a, b) => b.score - a.score || a.entry.eco.localeCompare(b.entry.eco));
  return scored.slice(0, limit).map((s) => s.entry);
}
