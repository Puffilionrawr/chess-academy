import React from 'react';
import type {
  ParsedTournamentInvalidItem,
  TournamentBatchAccountRow,
} from '../utils/tournamentBatchParser';

export interface TournamentPdfSheetProps {
  title: string;
  subtitle: string;
  auditorLabel: string;
  threshold: number;
  sortedAllRows: TournamentBatchAccountRow[];
  detectedRows: TournamentBatchAccountRow[];
  manualCheckRows: TournamentBatchAccountRow[];
  invalidItems: ParsedTournamentInvalidItem[];
  includeFullList: boolean;
  includeManualList: boolean;
}

/**
 * Pure White-Label Editorial A4 Report Sheet.
 * Contains ZERO website links, ZERO application branding, and ZERO automatic dates.
 * Used identically for both the live modal A4 Preview and the actual @media print PDF export.
 */
export const TournamentPdfSheet: React.FC<TournamentPdfSheetProps> = ({
  title,
  subtitle,
  auditorLabel,
  threshold,
  sortedAllRows,
  detectedRows,
  manualCheckRows,
  invalidItems,
  includeFullList,
  includeManualList,
}) => {
  const manualTotalCount = manualCheckRows.length + invalidItems.length;
  const displayTitle = title.trim() || 'Laporan Screening Turnamen';
  const displaySubtitle = subtitle.trim();
  const displayAuditor = auditorLabel.trim();

  return (
    <div className="tournament-pdf-sheet">
      {/* Top Split Accent Rule */}
      <div className="pdf-accent-bar">
        <div className="pdf-accent-primary" />
        <div className="pdf-accent-secondary" />
      </div>

      {/* Executive Editorial Header (100% Manual Input, Zero URL, Zero Auto-Date) */}
      <div className="pdf-header-block">
        <div className="pdf-header-meta-row">
          <span className="pdf-eyebrow-pill">LAPORAN AUDIT FAIR PLAY</span>
          {displayAuditor && <span className="pdf-auditor-tag">{displayAuditor}</span>}
        </div>
        <h1 className="pdf-main-title">{displayTitle}</h1>
        {displaySubtitle && <p className="pdf-subtitle">{displaySubtitle}</p>}
      </div>

      {/* 4-Column Executive KPI Strip */}
      <div className="pdf-kpi-grid">
        <div className="pdf-kpi-card">
          <div className="pdf-kpi-label">Peserta Valid</div>
          <div className="pdf-kpi-value">{sortedAllRows.length}</div>
          <div className="pdf-kpi-sub">Akun diperiksa</div>
        </div>
        <div className="pdf-kpi-card">
          <div className="pdf-kpi-label">Ambang Batas</div>
          <div className="pdf-kpi-value">&ge; {threshold}%</div>
          <div className="pdf-kpi-sub">Indeks Anomali</div>
        </div>
        <div
          className={`pdf-kpi-card ${
            detectedRows.length > 0 ? 'pdf-kpi-card-alert' : 'pdf-kpi-card-clean'
          }`}
        >
          <div className="pdf-kpi-label">Prioritas Review</div>
          <div className="pdf-kpi-value">{detectedRows.length}</div>
          <div className="pdf-kpi-sub">
            {detectedRows.length > 0 ? 'Perlu verifikasi wasit' : 'Di bawah ambang'}
          </div>
        </div>
        <div className="pdf-kpi-card">
          <div className="pdf-kpi-label">Cek Manual</div>
          <div className="pdf-kpi-value">{manualTotalCount}</div>
          <div className="pdf-kpi-sub">404 / Invalid / Data kurang</div>
        </div>
      </div>

      {/* Section 01: Priority Detected Accounts */}
      <section className="pdf-section">
        <div className="pdf-section-header">
          <span className="pdf-section-num">01</span>
          <h2 className="pdf-section-title">
            Akun Prioritas Review (Indeks Anomali &ge; {threshold}%)
          </h2>
        </div>

        {detectedRows.length === 0 ? (
          <div className="pdf-clean-callout">
            Seluruh peserta valid yang berhasil diproses berada di bawah ambang batas Indeks Anomali{' '}
            {threshold}%. Tidak ditemukan akun prioritas tinggi pada tahap screening statistik ini.
          </div>
        ) : (
          <table className="pdf-data-table">
            <thead>
              <tr>
                <th className="pdf-col-num">No</th>
                <th>Username</th>
                <th className="pdf-col-right">Indeks</th>
                <th>Kategori</th>
                <th className="pdf-col-right">Elo Rapid</th>
                <th className="pdf-col-right">Game</th>
                <th>Catatan</th>
              </tr>
            </thead>
            <tbody>
              {detectedRows.map((row, idx) => {
                const badgeTone =
                  row.isOfficiallyBanned || (row.anomalyIndex ?? 0) >= 70
                    ? 'pdf-pill-high'
                    : (row.anomalyIndex ?? 0) >= 50
                    ? 'pdf-pill-moderate'
                    : (row.anomalyIndex ?? 0) >= 30
                    ? 'pdf-pill-watch'
                    : 'pdf-pill-normal';
                return (
                  <tr key={`pdf-det-${row.id}`}>
                    <td className="pdf-col-num pdf-mono">{idx + 1}</td>
                    <td className="pdf-mono pdf-strong">{row.username}</td>
                    <td className="pdf-col-right pdf-mono pdf-strong">
                      {row.anomalyIndex !== null ? `${row.anomalyIndex}%` : '-'}
                    </td>
                    <td>
                      <span className={`pdf-pill ${badgeTone}`}>
                        {row.isOfficiallyBanned
                          ? 'Ditutup Fair Play'
                          : row.fairPlayLevelLabel ?? 'Prioritas'}
                      </span>
                    </td>
                    <td className="pdf-col-right pdf-mono">
                      {row.eloRapid !== null ? row.eloRapid : '-'}
                    </td>
                    <td className="pdf-col-right pdf-mono">{row.gamesCount}</td>
                    <td className="pdf-muted">{row.statusNote.replace(/\s*·\s*Cache/i, '')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {/* Section 02: Complete Results Table */}
      {includeFullList && sortedAllRows.length > 0 && (
        <section className="pdf-section">
          <div className="pdf-section-header">
            <span className="pdf-section-num">02</span>
            <h2 className="pdf-section-title">
              Rekapitulasi Lengkap Peserta ({sortedAllRows.length} Akun)
            </h2>
          </div>
          <table className="pdf-data-table">
            <thead>
              <tr>
                <th className="pdf-col-num">No</th>
                <th>Username</th>
                <th className="pdf-col-right">Indeks Anomali</th>
                <th className="pdf-col-right">Elo Rapid</th>
                <th className="pdf-col-right">Game</th>
                <th>Status Screening</th>
              </tr>
            </thead>
            <tbody>
              {sortedAllRows.map((row, idx) => {
                const pillClass =
                  row.isOfficiallyBanned || (row.anomalyIndex ?? -1) >= 70
                    ? 'pdf-pill-high'
                    : (row.anomalyIndex ?? -1) >= 50
                    ? 'pdf-pill-moderate'
                    : (row.anomalyIndex ?? -1) >= 30
                    ? 'pdf-pill-watch'
                    : row.status === 'done'
                    ? 'pdf-pill-normal'
                    : 'pdf-pill-neutral';
                return (
                  <tr key={`pdf-all-${row.id}`}>
                    <td className="pdf-col-num pdf-mono">{idx + 1}</td>
                    <td className="pdf-mono pdf-strong">{row.username}</td>
                    <td className="pdf-col-right pdf-mono pdf-strong">
                      {row.anomalyIndex !== null ? `${row.anomalyIndex}%` : '-'}
                    </td>
                    <td className="pdf-col-right pdf-mono">
                      {row.eloRapid !== null ? row.eloRapid : '-'}
                    </td>
                    <td className="pdf-col-right pdf-mono">
                      {row.status === 'done' || row.status === 'insufficient_data'
                        ? row.gamesCount
                        : '-'}
                    </td>
                    <td>
                      <span className={`pdf-pill ${pillClass}`}>
                        {row.statusNote.replace(/\s*·\s*Cache/i, '')}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {/* Section 03: Manual Check / Invalid Accounts */}
      {includeManualList && (manualCheckRows.length > 0 || invalidItems.length > 0) && (
        <section className="pdf-section">
          <div className="pdf-section-header">
            <span className="pdf-section-num">{includeFullList ? '03' : '02'}</span>
            <h2 className="pdf-section-title">
              Daftar Akun Gagal Diproses / Perlu Cek Manual ({manualTotalCount})
            </h2>
          </div>
          <table className="pdf-data-table">
            <thead>
              <tr>
                <th className="pdf-col-num">No</th>
                <th>Kandidat / Username</th>
                <th>Keterangan Verifikasi</th>
              </tr>
            </thead>
            <tbody>
              {manualCheckRows.map((row, idx) => (
                <tr key={`pdf-man-${row.id}`}>
                  <td className="pdf-col-num pdf-mono">{idx + 1}</td>
                  <td className="pdf-mono pdf-strong">{row.username}</td>
                  <td className="pdf-muted">{row.statusNote}</td>
                </tr>
              ))}
              {invalidItems.map((inv, idx) => (
                <tr key={`pdf-inv-${inv.id}`}>
                  <td className="pdf-col-num pdf-mono">{manualCheckRows.length + idx + 1}</td>
                  <td className="pdf-mono pdf-strong">{inv.rawCandidate}</td>
                  <td className="pdf-muted">Format tidak valid: {inv.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* White-Label Methodology & Fair-Play Disclaimer (Zero Brand/URL/Date) */}
      <div className="pdf-disclaimer-box">
        <strong>Catatan Metodologi &amp; Fair Play:</strong> Indeks Anomali Statistik disusun dari
        evaluasi profil publik, konsistensi akurasi terhadap tingkat rating, pola waktu berpikir per
        langkah, dan riwayat status akun sebagai screening awal bagi panitia. Skor ini bukan bukti
        mutlak kecurangan; verifikasi manual atas partai pertandingan dan keputusan sanksi sepenuhnya
        merupakan kewenangan wasit dan panitia turnamen.
      </div>
    </div>
  );
};
