/**
 * Reproducible generator for src/data/ecoBookData.json
 * Source: lichess-org/chess-openings (CC0-1.0 Public Domain)
 * https://github.com/lichess-org/chess-openings
 *
 * Fetches volumes a.tsv .. e.tsv, replays every single line with chess.js to guarantee
 * 100% move legality, strips move numbers into compact SAN sequences, and precomputes
 * collision-checked 64-bit FNV-1a hashes of normalized 4-field FENs so Karsa Catur
 * detects both exact opening lines AND transpositions offline in O(1).
 */

import fs from 'node:fs';
import path from 'node:path';
import { Chess } from 'chess.js';

const VOLUMES = ['a', 'b', 'c', 'd', 'e'] as const;
const RAW_BASE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master';

function normalizeFen(fullFen: string): string {
  return fullFen.split(' ').slice(0, 4).join(' ');
}

/** Deterministic 64-bit FNV-1a hash encoded as compact base36 string (~12-13 chars) */
function hashNormalizedFen(fullFen: string): string {
  const norm = normalizeFen(fullFen);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < norm.length; i++) {
    hash ^= BigInt(norm.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(36);
}

function pgnToSanArray(pgnText: string): string[] {
  return pgnText
    .replace(/\d+\.(\.\.)?\s*/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

interface RawEcoEntry {
  eco: string;
  name: string;
  moves: string;
  plyCount: number;
}

/**
 * High-frequency club & master mainline extensions (including common move-order transpositions)
 * that Chess.com treats as Book Moves even when ECO stops assigning new sub-names.
 */
const SUPPLEMENTAL_MAINLINES: Array<[string, string, string]> = [
  // London System & Jobava London (all common move orders & responses)
  ['D00', 'London System: Classical Main Line', 'd4 d5 Bf4 Nf6 e3 e6 Nf3 Bd6 Bg3 O-O Nbd2 c5 c3 Nc6 Bd3'],
  ['D00', 'London System: c5 Setup', 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6 Bg3 O-O Bd3'],
  ['D00', 'London System: Bf5 Symmetrical', 'd4 d5 Bf4 Nf6 e3 Bf5 Nf3 e6 c4 c6 Nc3 Nbd7 Qb3'],
  ['D00', 'London System: Early c5 & Qb6', 'd4 d5 Bf4 c5 e3 Nc6 c3 Nf6 Nd2 Bf5 Ngf3 e6 Qb3 Qc8'],
  ['D02', 'London System: Classical Main Line (2.Nf3)', 'd4 d5 Nf3 Nf6 Bf4 e6 e3 Bd6 Bg3 O-O Nbd2 c5 c3 Nc6 Bd3'],
  ['D02', 'London System: Bf5 Line', 'd4 d5 Nf3 Nf6 Bf4 Bf5 e3 e6 c4 c6 Nc3 Nbd7'],
  ['A48', 'London System: King\'s Indian Setup', 'd4 Nf6 Nf3 g6 Bf4 Bg7 e3 O-O Be2 d6 h3 c5 c3'],
  ['D01', 'Rapport-Jobava London System: Main Line', 'd4 d5 Nc3 Nf6 Bf4 e6 e3 Bd6 Bg3 O-O Nf3 c5'],
  ['D01', 'Rapport-Jobava London System: c5 Line', 'd4 d5 Nc3 Nf6 Bf4 c5 e3 a6 Nf3 Nc6'],

  // Italian Game (Giuoco Pianissimo & Two Knights continuations)
  ['C54', 'Italian Game: Giuoco Pianissimo Main Line', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O a6 Bb3 Ba7 h3 O-O Re1'],
  ['C54', 'Italian Game: Giuoco Pianissimo (4...a6)', 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6 c3 a6 Bb3 Ba7'],
  ['C55', 'Italian Game: Two Knights Modern Bishop\'s Opening', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 c3 d6 O-O a6 Bb3 Ba7'],
  ['C50', 'Italian Game: Hungarian Defense Main Line', 'e4 e5 Nf3 Nc6 Bc4 Be7 d4 d6 O-O Nf6 Nc3 O-O'],

  // Ruy Lopez (Morphy, Cozio, Berlin, Old Steinitz, Exchange)
  ['C60', 'Ruy Lopez: Cozio Defense', 'e4 e5 Nf3 Nc6 Bb5 Nge7 O-O g6 c3 Bg7 d4 exd4 cxd4'],
  ['C60', 'Ruy Lopez: Cozio Defense (4.O-O a6)', 'e4 e5 Nf3 Nc6 Bb5 Nge7 O-O a6 Ba4 g6'],
  ['C62', 'Ruy Lopez: Old Steinitz Defense Main Line', 'e4 e5 Nf3 Nc6 Bb5 d6 d4 Bd7 Nc3 Nf6 O-O Be7 Re1'],
  ['C65', 'Ruy Lopez: Berlin Defense (4.d3)', 'e4 e5 Nf3 Nc6 Bb5 Nf6 d3 Bc5 c3 O-O O-O d6'],
  ['C67', 'Ruy Lopez: Berlin Endgame', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8'],
  ['C68', 'Ruy Lopez: Exchange Variation', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6 d4 exd4 Nxd4'],
  ['C88', 'Ruy Lopez: Closed Main Line', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d6 h3'],

  // Sicilian Defense (Bowdler, Alapin, Closed, Smith-Morra, Najdorf, Dragon, Classical)
  ['B20', 'Sicilian Defense: Bowdler Attack Main Line', 'e4 c5 Bc4 e6 Nc3 Nc6 Nf3 Nf6 O-O d5 exd5 exd5'],
  ['B20', 'Sicilian Defense: Bowdler Attack (2...Nc6)', 'e4 c5 Bc4 Nc6 Nf3 e6 O-O Nf6 Re1 d5'],
  ['B22', 'Sicilian Defense: Alapin (2...Nf6)', 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4'],
  ['B22', 'Sicilian Defense: Alapin (2...d5)', 'e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 e6 Be2 Nc6 O-O'],
  ['B21', 'Sicilian Defense: Smith-Morra Gambit Accepted', 'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 d6 Bc4 e6 O-O Nf6 Qe2'],
  ['B23', 'Sicilian Defense: Grand Prix Attack', 'e4 c5 Nc3 Nc6 f4 g6 Nf3 Bg7 Bb5 Nd4 O-O'],
  ['B30', 'Sicilian Defense: Rossolimo Variation', 'e4 c5 Nf3 Nc6 Bb5 g6 O-O Bg7 Re1 Nf6 c3 O-O'],
  ['B52', 'Sicilian Defense: Moscow Variation', 'e4 c5 Nf3 d6 Bb5+ Bd7 Bxd7+ Qxd7 O-O Nc6 c3 Nf6'],
  ['B76', 'Sicilian Defense: Yugoslav Attack', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O Qd2 Nc6 Bc4 Bd7 O-O-O'],
  ['B90', 'Sicilian Defense: Najdorf English Attack', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O'],

  // French & Caro-Kann & Scandinavian
  ['C02', 'French Defense: Advance Main Line', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 c4 Be2'],
  ['C01', 'French Defense: Exchange Symmetrical', 'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6 O-O O-O'],
  ['C03', 'French Defense: Tarrasch Variation', 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6 Ne2'],
  ['B12', 'Caro-Kann Defense: Advance Main Line', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3 cxd4 Nxd4'],
  ['B12', 'Caro-Kann Defense: Advance Short Variation', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 Nd7 O-O Ne7'],
  ['B13', 'Caro-Kann Defense: Exchange Variation Main Line', 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6 Bf4 Bg4'],
  ['B18', 'Caro-Kann Defense: Classical Main Line', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7'],
  ['B01', 'Scandinavian Defense: Mieses-Kotroc Main Line', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5'],
  ['B01', 'Scandinavian Defense: Modern Variation', 'e4 d5 exd5 Nf6 d4 Nxd5 Nf3 g6 Be2 Bg7 O-O O-O'],

  // Queen's Gambit, Slav, Semi-Slav, King's Indian, Nimzo-Indian, Catalan, English
  ['D37', 'Queen\'s Gambit Declined: Classical', 'd4 d5 c4 e6 Nc3 Nf6 Nf3 Be7 Bf4 O-O e3 Nbd7'],
  ['D35', 'Queen\'s Gambit Declined: Exchange Carlsbad', 'd4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 c6 Bd3 Nbd7 Qc2'],
  ['D15', 'Slav Defense: Main Line', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O'],
  ['D45', 'Semi-Slav Defense: Main Line', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7 Bd3 dxc4 Bxc4 b5 Bd3'],
  ['E62', 'King\'s Indian Defense: Classical Main Line', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7'],
  ['E06', 'Catalan Opening: Closed Main Line', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6'],
  ['E20', 'Nimzo-Indian Defense: Rubinstein Main Line', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5 Nf3 c5 O-O'],
  ['C42', 'Petrov\'s Defense: Classical Main Line', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3 Be7 O-O Nc6 Re1'],
  ['C41', 'Philidor Defense: Exchange Variation', 'e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7 Be2 O-O O-O'],
  ['C45', 'Scotch Game: Classical Main Line', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7'],
  ['C28', 'Vienna Game: Main Line', 'e4 e5 Nc3 Nf6 Bc4 Nc6 d3 Bb4 Nf3 d6 O-O'],
];

async function main() {
  const entries: RawEcoEntry[] = [];
  const seenMoves = new Set<string>();
  const hashCollisionCheck = new Map<string, string>();
  const allPositionHashes = new Set<string>();
  const terminalHashToEntry = new Map<string, { idx: number; plyCount: number }>();

  let skipped = 0;

  for (const vol of VOLUMES) {
    const url = `${RAW_BASE}/${vol}.tsv`;
    console.log(`Fetching ${url}...`);
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
    }
    const text = await res.text();
    const lines = text.split(/\r?\n/).slice(1);

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const parts = line.split('\t');
      if (parts.length < 3) continue;

      const eco = parts[0].trim();
      const name = parts[1].trim();
      const sanTokens = pgnToSanArray(parts[2]);
      if (sanTokens.length === 0) continue;

      const chess = new Chess();
      const verifiedSan: string[] = [];
      const intermediateHashes: string[] = [];
      let valid = true;

      for (const token of sanTokens) {
        try {
          const mv = chess.move(token);
          if (!mv) {
            valid = false;
            break;
          }
          verifiedSan.push(mv.san);
          const fen = chess.fen();
          const norm = normalizeFen(fen);
          const h = hashNormalizedFen(fen);
          const prevNorm = hashCollisionCheck.get(h);
          if (prevNorm && prevNorm !== norm) {
            throw new Error(`FNV-1a hash collision between "${prevNorm}" and "${norm}"`);
          }
          hashCollisionCheck.set(h, norm);
          intermediateHashes.push(h);
        } catch (err) {
          if (err instanceof Error && err.message.startsWith('FNV-1a')) throw err;
          valid = false;
          break;
        }
      }

      if (!valid) {
        skipped++;
        continue;
      }

      const movesStr = verifiedSan.join(' ');
      if (seenMoves.has(movesStr)) continue;
      seenMoves.add(movesStr);

      const entryIdx = entries.length;
      entries.push({
        eco,
        name,
        moves: movesStr,
        plyCount: verifiedSan.length,
      });

      for (const h of intermediateHashes) {
        allPositionHashes.add(h);
      }

      const terminalHash = intermediateHashes[intermediateHashes.length - 1];
      const existing = terminalHashToEntry.get(terminalHash);
      if (!existing || verifiedSan.length >= existing.plyCount) {
        terminalHashToEntry.set(terminalHash, {
          idx: entryIdx,
          plyCount: verifiedSan.length,
        });
      }
    }
  }

  // Merge supplemental deep club & master mainlines (preserving exact ECO lines where already present)
  let supplementalAdded = 0;
  for (const [eco, name, movesText] of SUPPLEMENTAL_MAINLINES) {
    const sanTokens = pgnToSanArray(movesText);
    const chess = new Chess();
    const verifiedSan: string[] = [];
    const intermediateHashes: string[] = [];
    let valid = true;

    for (const token of sanTokens) {
      const mv = chess.move(token);
      if (!mv) {
        valid = false;
        throw new Error(`Illegal supplemental move "${token}" in ${eco} ${name}`);
      }
      verifiedSan.push(mv.san);
      const fen = chess.fen();
      const norm = normalizeFen(fen);
      const h = hashNormalizedFen(fen);
      const prevNorm = hashCollisionCheck.get(h);
      if (prevNorm && prevNorm !== norm) {
        throw new Error(`FNV-1a hash collision between "${prevNorm}" and "${norm}"`);
      }
      hashCollisionCheck.set(h, norm);
      intermediateHashes.push(h);
    }

    if (!valid) continue;
    const movesStr = verifiedSan.join(' ');
    if (seenMoves.has(movesStr)) continue;
    seenMoves.add(movesStr);

    const entryIdx = entries.length;
    entries.push({
      eco,
      name,
      moves: movesStr,
      plyCount: verifiedSan.length,
    });
    supplementalAdded++;

    for (const h of intermediateHashes) {
      allPositionHashes.add(h);
    }
    const terminalHash = intermediateHashes[intermediateHashes.length - 1];
    const existing = terminalHashToEntry.get(terminalHash);
    if (!existing || verifiedSan.length >= existing.plyCount) {
      terminalHashToEntry.set(terminalHash, {
        idx: entryIdx,
        plyCount: verifiedSan.length,
      });
    }
  }

  // Compact lossless wire format (no duplicated hashes, minimal JSON punctuation overhead)
  const entriesTsv = entries.map((e) => `${e.eco}\t${e.name}\t${e.moves}`).join('\n');
  const terminalPairs: string[] = [];
  for (const [h, info] of terminalHashToEntry.entries()) {
    terminalPairs.push(`${h}:${info.idx}`);
  }
  const extraHashes: string[] = [];
  for (const h of allPositionHashes) {
    if (!terminalHashToEntry.has(h)) {
      extraHashes.push(h);
    }
  }

  const payload = {
    source: 'lichess-org/chess-openings (CC0-1.0) + curated deep mainlines',
    count: entries.length,
    entriesTsv,
    terminalMapStr: terminalPairs.join('|'),
    extraHashesStr: extraHashes.join('|'),
  };

  const outPath = path.resolve(process.cwd(), 'src/data/ecoBookData.json');
  fs.writeFileSync(outPath, JSON.stringify(payload), 'utf8');
  const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);

  console.log(
    `Generated ${outPath}: ${entries.length} verified ECO lines (+${supplementalAdded} deep mainlines), ${allPositionHashes.size} unique collision-free FEN hashes (${sizeKb} KB raw, skipped=${skipped}).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
