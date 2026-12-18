import { useState } from 'react';
import { Check, CheckCircle2, Copy, Download } from 'lucide-react';
import type { ConversionResult } from '../types/converter';
import { downloadBlob, formatBytes } from '../utils/fileHelpers';

interface ResultPanelProps {
  result: ConversionResult;
}

export function ResultPanel({ result }: ResultPanelProps) {
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [copied, setCopied] = useState(false);

  const handleCopyText = async () => {
    if (!result.previewText) return;
    await navigator.clipboard.writeText(result.previewText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const currentSheet = result.previewTable?.[activeSheetIdx];

  return (
    <div className="result-panel">
      <div className="result-banner">
        <div className="result-info">
          <span className="result-check">
            <CheckCircle2 size={22} />
          </span>
          <div>
            <h4 style={{ fontSize: '1rem', fontWeight: 700 }}>Konversi Berhasil!</h4>
            <p style={{ margin: '2px 0 0', fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              {result.summary} • <strong>{result.filename}</strong> ({formatBytes(result.blob.size)})
            </p>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          onClick={() => downloadBlob(result.blob, result.filename)}
        >
          <Download size={17} />
          <span>Unduh {result.filename.endsWith('.zip') ? 'Semua (.ZIP)' : 'Hasil'}</span>
        </button>
      </div>

      {result.previewImages && result.previewImages.length > 0 && (
        <div className="preview-box">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: '0.9rem' }}>
              Pratinjau Gambar ({result.previewImages.length} file)
            </strong>
          </div>
          <div className="preview-gallery">
            {result.previewImages.map((img) => (
              <div key={`${img.page}-${img.filename}`} className="preview-card">
                <img src={img.url} alt={img.filename} />
                <div className="preview-card-foot">
                  <span
                    style={{
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      maxWidth: '115px',
                    }}
                    title={img.filename}
                  >
                    {img.filename}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    title={`Unduh ${img.filename}`}
                    onClick={() => downloadBlob(img.blob, img.filename)}
                  >
                    <Download size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {result.previewTable && result.previewTable.length > 0 && (
        <div className="preview-box">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
            <strong style={{ fontSize: '0.9rem' }}>Pratinjau Data Excel</strong>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {result.previewTable.map((sheet, idx) => (
                <button
                  key={sheet.sheetName}
                  type="button"
                  className={`tab-btn ${idx === activeSheetIdx ? 'active' : ''}`}
                  style={{ padding: '4px 10px', fontSize: '0.78rem' }}
                  onClick={() => setActiveSheetIdx(idx)}
                >
                  {sheet.sheetName}
                </button>
              ))}
            </div>
          </div>

          {currentSheet && (
            <div className="table-scroll">
              <table className="preview-table">
                <tbody>
                  {currentSheet.rows.slice(0, 60).map((row, rIdx) => (
                    <tr key={rIdx}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} title={cell}>
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {typeof result.previewText === 'string' && (
        <div className="preview-box">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: '0.9rem' }}>Pratinjau Teks</strong>
            <button type="button" className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '0.8rem' }} onClick={handleCopyText}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              <span>{copied ? 'Tersalin!' : 'Salin Teks'}</span>
            </button>
          </div>
          <div className="text-preview-area">
            {result.previewText || '(Tidak ada teks yang terdeteksi pada dokumen ini.)'}
          </div>
        </div>
      )}
    </div>
  );
}
