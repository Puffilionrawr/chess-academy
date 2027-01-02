import React, { useEffect } from 'react';
import {
  BookOpen,
  ExternalLink,
  HelpCircle,
  Mail,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';

export type LegalDocTab = 'privacy' | 'terms' | 'disclaimer' | 'licenses' | 'contact';

interface LegalFooterProps {
  onOpenDoc: (tab: LegalDocTab) => void;
  onOpenOnboarding: () => void;
}

export const GlobalLegalFooter: React.FC<LegalFooterProps> = ({
  onOpenDoc,
  onOpenOnboarding,
}) => {
  return (
    <footer className="no-print border-t border-slate-800/80 bg-slate-950/70 mt-8 pb-20 lg:pb-6">
      <div className="max-w-7xl mx-auto px-4 py-5 flex flex-col md:flex-row md:items-center md:justify-between gap-3 text-xs text-slate-400">
        <div className="space-y-1">
          <div className="font-semibold text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Karsa Catur</span>
            <span className="text-slate-600">•</span>
            <span className="text-slate-400 font-normal">
              Ditenagai Stockfish (GNU GPLv3) &amp; ECO Openings (CC0)
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Proyek independen — tidak berafiliasi dengan Chess.com, Lichess, maupun FIDE.
          </p>
        </div>

        <nav aria-label="Tautan Legal dan Bantuan" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] font-medium">
          <button
            type="button"
            onClick={onOpenOnboarding}
            className="text-slate-300 hover:text-accent-light inline-flex items-center gap-1 transition-colors"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            Panduan Cepat
          </button>
          <button
            type="button"
            onClick={() => onOpenDoc('privacy')}
            className="hover:text-white transition-colors"
          >
            Kebijakan Privasi
          </button>
          <button
            type="button"
            onClick={() => onOpenDoc('terms')}
            className="hover:text-white transition-colors"
          >
            Syarat &amp; Ketentuan
          </button>
          <button
            type="button"
            onClick={() => onOpenDoc('disclaimer')}
            className="hover:text-white transition-colors"
          >
            Disclaimer
          </button>
          <button
            type="button"
            onClick={() => onOpenDoc('licenses')}
            className="text-accent-light hover:underline transition-colors"
          >
            Lisensi Open-Source (GPLv3)
          </button>
          <button
            type="button"
            onClick={() => onOpenDoc('contact')}
            className="hover:text-white transition-colors"
          >
            Kontak
          </button>
        </nav>
      </div>
    </footer>
  );
};

interface LegalModalProps {
  activeTab: LegalDocTab | null;
  onSelectTab: (tab: LegalDocTab) => void;
  onClose: () => void;
}

const LEGAL_TABS: Array<{ id: LegalDocTab; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'privacy', label: 'Privasi', icon: ShieldCheck },
  { id: 'terms', label: 'Syarat', icon: Scale },
  { id: 'disclaimer', label: 'Non-Afiliasi', icon: BookOpen },
  { id: 'licenses', label: 'Lisensi GPLv3', icon: Scale },
  { id: 'contact', label: 'Kontak', icon: Mail },
];

export const LegalModal: React.FC<LegalModalProps> = ({
  activeTab,
  onSelectTab,
  onClose,
}) => {
  useEffect(() => {
    if (!activeTab) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeTab, onClose]);

  if (!activeTab) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ui-surface-solid border rounded-2xl shadow-2xl max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 shrink-0">
          <h2 id="legal-modal-title" className="text-base sm:text-lg font-bold text-white">
            Informasi Legal, Privasi &amp; Lisensi Open-Source
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dokumen legal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-3 pb-2 border-b border-slate-800/80 shrink-0 overflow-x-auto">
          <div className="inline-flex gap-1.5">
            {LEGAL_TABS.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTab(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                    activeTab === t.id
                      ? 'btn-accent shadow'
                      : 'ui-surface-deep border border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1 text-xs sm:text-sm text-slate-300 space-y-3.5 leading-relaxed">
          {activeTab === 'privacy' && (
            <>
              <h3 className="text-sm font-bold text-white">Kebijakan Privasi (Client-Side First)</h3>
              <p>
                Karsa Catur berjalan sepenuhnya di sisi peramban (<em>client-side</em>). Pengaturan, progres Akademi, riwayat partai, dan cache scouting disimpan secara lokal di perangkatmu menggunakan <code className="text-slate-200">localStorage</code> dan <code className="text-slate-200">IndexedDB</code>.
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  <strong className="text-white">Gemini API Key (BYOK):</strong> Hanya disimpan di perangkatmu dan dikirim langsung ke endpoint resmi Google Gemini API saat kamu memakai fitur AI Coach.
                </li>
                <li>
                  <strong className="text-white">Data Peserta Mode Turnamen:</strong> Teks pendaftaran WhatsApp diproses 100% di RAM browser; baris nomor HP dibuang secara langsung dan tidak pernah disimpan ke penyimpanan lokal maupun dikirim ke pihak mana pun.
                </li>
                <li>
                  <strong className="text-white">Permintaan API Publik:</strong> Fitur Scouting, Review Link, dan Opening Explorer menghubungi API publik Chess.com / Lichess langsung dari browser (atau lewat Proxy opsional yang kamu atur sendiri).
                </li>
              </ul>
            </>
          )}

          {activeTab === 'terms' && (
            <>
              <h3 className="text-sm font-bold text-white">Syarat &amp; Ketentuan Penggunaan</h3>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>
                  Aplikasi ini disediakan untuk tujuan pendidikan, latihan catur, analisis pascapertandingan, dan persiapan turnamen secara sah.
                </li>
                <li>
                  <strong className="text-white">Larangan Kecurangan Real-Time:</strong> Pengguna dilarang keras memakai bantuan analisis Stockfish atau AI Karsa Catur untuk bermain curang pada pertandingan online berperingkat maupun turnamen aktif di platform mana pun.
                </li>
                <li>
                  <strong className="text-white">Indeks Anomali Fair Play:</strong> Skor anomali statistik pada menu Scouting bersifat indikasi awal bagi panitia, bukan bukti hukum atau vonis pasti kecurangan. Keputusan sanksi turnamen sepenuhnya menjadi tanggung jawab wasit/panitia setelah verifikasi manual.
                </li>
              </ul>
            </>
          )}

          {activeTab === 'disclaimer' && (
            <>
              <h3 className="text-sm font-bold text-white">Disclaimer Non-Afiliasi</h3>
              <p>
                Karsa Catur adalah proyek perangkat lunak edukasi independen dan <strong>tidak berafiliasi, tidak disponsori, dan tidak disahkan</strong> oleh <strong>Chess.com</strong>, <strong>Lichess.org</strong>, <strong>FIDE (Fédération Internationale des Échecs)</strong>, maupun <strong>Google</strong>.
              </p>
              <p>
                Seluruh nama merek, logo platform pihak ketiga, serta data profil publik tetap menjadi hak milik pemegang merek masing-masing dan diakses sesuai ketersediaan API publik mereka.
              </p>
            </>
          )}

          {activeTab === 'licenses' && (
            <>
              <h3 className="text-sm font-bold text-white">Lisensi &amp; Atribusi Open-Source</h3>
              <div className="rounded-xl ui-surface-deep border border-emerald-500/35 p-3.5 space-y-2">
                <div className="text-xs font-bold text-emerald-300 uppercase tracking-wider">
                  Stockfish Chess Engine — GNU General Public License v3.0 (GPLv3)
                </div>
                <p className="text-xs text-slate-300">
                  Karsa Catur menyertakan dan menjalankan biner WebAssembly <strong>Stockfish</strong> (Stockfish 19 NNUE &amp; Stockfish 10) di Web Worker terpisah. Stockfish adalah perangkat lunak bebas berlisensi <strong>GNU GPLv3</strong>.
                </p>
                <div className="flex flex-wrap gap-3 text-xs pt-1">
                  <a
                    href="https://github.com/official-stockfish/Stockfish"
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent-light hover:underline inline-flex items-center gap-1"
                  >
                    Source Code Resmi Stockfish <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href="https://github.com/nmrugg/stockfish.js"
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent-light hover:underline inline-flex items-center gap-1"
                  >
                    Build Stockfish WASM (stockfish.js) <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href="https://www.gnu.org/licenses/gpl-3.0.html"
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent-light hover:underline inline-flex items-center gap-1"
                  >
                    Teks Lisensi GNU GPLv3 <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>

              <div className="rounded-xl ui-surface-deep border border-slate-800 p-3.5 space-y-1.5">
                <div className="text-xs font-bold text-white">
                  Dataset Pembukaan ECO — lichess-org/chess-openings (CC0 1.0 Public Domain)
                </div>
                <p className="text-xs text-slate-400">
                  Katalog 3.911 variasi teori pembukaan ECO diadaptasi dari repositori terbuka{' '}
                  <a
                    href="https://github.com/lichess-org/chess-openings"
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent-light hover:underline"
                  >
                    lichess-org/chess-openings
                  </a>{' '}
                  di bawah dedikasi domain publik <strong>CC0 1.0 Universal</strong>.
                </p>
              </div>

              <div className="rounded-xl ui-surface-deep border border-slate-800 p-3.5 space-y-1 text-xs text-slate-400">
                <div className="font-bold text-slate-200">Pustaka Open-Source Lainnya (MIT / BSD / ISC / OFL)</div>
                <p>
                  React, Vite, Tailwind CSS, chess.js (BSD-2-Clause), Three.js (MIT), mp4-muxer (MIT), Lucide Icons (ISC), Fontsource Inter &amp; JetBrains Mono (SIL OFL 1.1).
                </p>
              </div>
            </>
          )}

          {activeTab === 'contact' && (
            <>
              <h3 className="text-sm font-bold text-white">Kontak &amp; Laporan Masalah</h3>
              <p>
                Karsa Catur dikembangkan secara independen. Untuk laporan bug, permintaan penghapusan/privasi, masukan kurikulum, atau kolaborasi turnamen catur:
              </p>
              <div className="rounded-xl ui-surface-deep border border-slate-800 p-3.5 space-y-1.5 text-xs">
                <div>
                  <span className="text-slate-400">Pengembang:</span>{' '}
                  <strong className="text-white">Neilo Febrian Utomo (Puffilionrawr)</strong>
                </div>
                <div>
                  <span className="text-slate-400">GitHub:</span>{' '}
                  <a
                    href="https://github.com/Puffilionrawr"
                    target="_blank"
                    rel="noreferrer"
                    className="text-accent-light hover:underline"
                  >
                    github.com/Puffilionrawr
                  </a>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-800 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl btn-accent text-xs font-bold"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
