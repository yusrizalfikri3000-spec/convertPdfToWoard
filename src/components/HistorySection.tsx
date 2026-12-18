import { Clock, Download, Trash2 } from 'lucide-react';
import type { HistoryItem } from '../types/converter';
import { formatBytes } from '../utils/fileHelpers';

interface HistorySectionProps {
  items: HistoryItem[];
  onClear: () => void;
}

export function HistorySection({ items, onClear }: HistorySectionProps) {
  if (items.length === 0) return null;

  return (
    <section className="history-card" aria-label="Riwayat konversi sesi ini">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Clock size={17} color="var(--text-muted)" />
          <h3 style={{ fontSize: '0.98rem', fontWeight: 700 }}>Riwayat Konversi Sesi Ini</h3>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onClear}>
          <Trash2 size={14} />
          <span>Bersihkan</span>
        </button>
      </div>

      <div className="history-list">
        {items.map((item) => (
          <div key={item.id} className="history-row">
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                {item.sourceName} → <span style={{ color: 'var(--primary)' }}>{item.outputName}</span>
              </div>
              <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                {item.summary} • {formatBytes(item.sizeBytes)}
              </div>
            </div>
            <a
              href={item.url}
              download={item.outputName}
              className="btn btn-secondary"
              style={{ padding: '6px 12px', fontSize: '0.8rem', textDecoration: 'none' }}
            >
              <Download size={14} />
              <span>Unduh Ulang</span>
            </a>
          </div>
        ))}
      </div>
    </section>
  );
}
