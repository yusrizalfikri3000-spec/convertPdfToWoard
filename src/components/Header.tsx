import { FileStack, Moon, Search, ShieldCheck, Sun, X } from 'lucide-react';
import type { BackendEngineKind } from '../converters/officeApi';

interface HeaderProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onResetHome: () => void;
  backendEngine?: BackendEngineKind;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export function Header({
  searchQuery,
  onSearchChange,
  onResetHome,
  backendEngine = null,
  theme,
  onToggleTheme,
}: HeaderProps) {
  const engineLabel =
    backendEngine === 'microsoft-office-com'
      ? 'Microsoft Office Engine Aktif'
      : backendEngine === 'cloud-pdf2docx'
      ? 'Cloud Engine Aktif (pdf2docx)'
      : '100% Privat di Browser';

  const engineTitle =
    backendEngine === 'microsoft-office-com'
      ? 'Terhubung ke Microsoft Office Engine lokal di komputer Anda (100% offline & privat)'
      : backendEngine === 'cloud-pdf2docx'
      ? 'Terhubung ke Cloud Engine Python pdf2docx + LibreOffice untuk konversi presisi tinggi'
      : 'Semua file diproses di browser Anda, tidak diunggah ke server mana pun';
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button type="button" className="brand" onClick={onResetHome}>
          <span className="brand-icon">
            <FileStack size={20} />
          </span>
          <span>
            <div className="brand-name">
              <span>MudahSaja</span>
              <span className="brand-tag">Studio</span>
            </div>
            <div className="brand-sub">Konverter PDF &amp; Dokumen Kantor</div>
          </span>
        </button>

        <div className="topbar-actions">
          <div className="search-box">
            <Search size={15} className="search-icon" />
            <input
              type="text"
              className="search-input"
              placeholder="Cari alat (Word, Excel, JPG, Gabung)..."
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              aria-label="Cari alat konversi"
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear"
                onClick={() => onSearchChange('')}
                aria-label="Hapus pencarian"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="privacy-pill" title={engineTitle}>
            {backendEngine ? (
              <span className="status-dot" aria-hidden="true" />
            ) : (
              <ShieldCheck size={15} />
            )}
            <span>{engineLabel}</span>
          </div>

          <button
            type="button"
            className="theme-toggle"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap'}
            aria-label={theme === 'dark' ? 'Beralih ke Mode Terang' : 'Beralih ke Mode Gelap'}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </div>
    </header>
  );
}
