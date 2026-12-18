import { useRef, useState } from 'react';
import type { DragEvent } from 'react';
import { ArrowDown, ArrowUp, FileText, Trash2, UploadCloud } from 'lucide-react';
import type { ToolDefinition } from '../types/converter';
import { formatBytes } from '../utils/fileHelpers';

interface DropzoneProps {
  tool: ToolDefinition;
  files: File[];
  pdfPageCounts: Record<string, number>;
  imagePreviews: Record<string, string>;
  onFilesSelected: (files: File[]) => void;
  onRemoveFile: (index: number) => void;
  onMoveFile: (index: number, direction: -1 | 1) => void;
  onClearAll: () => void;
}

export function Dropzone({
  tool,
  files,
  pdfPageCounts,
  imagePreviews,
  onFilesSelected,
  onRemoveFile,
  onMoveFile,
  onClearAll,
}: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const dropped = Array.from(e.dataTransfer.files || []);
    if (dropped.length > 0) {
      onFilesSelected(dropped);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files || []);
    if (picked.length > 0) {
      onFilesSelected(picked);
    }
    e.target.value = '';
  };

  return (
    <div>
      <div
        className={`dropzone ${dragging ? 'dragging' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept={tool.accept}
          multiple={tool.multiple}
          onChange={handleInputChange}
          style={{ display: 'none' }}
        />

        <span className="dropzone-icon">
          <UploadCloud size={26} />
        </span>

        <h4>
          {files.length > 0 && tool.multiple
            ? 'Tambah file lagi atau seret ke sini'
            : `Seret & lepas ${tool.acceptLabel} ke sini`}
        </h4>
        <p>
          atau klik tombol di bawah untuk memilih dari komputer Anda
        </p>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={(e) => {
            e.stopPropagation();
            inputRef.current?.click();
          }}
        >
          Pilih File dari Komputer
        </button>

        <span className="dropzone-hint-pill">
          Format didukung: {tool.acceptLabel} • Tanpa watermark
        </span>
      </div>

      {files.length > 0 && (
        <div className="file-list">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
              {files.length} file dipilih
            </span>
            <button type="button" className="btn btn-ghost" onClick={onClearAll}>
              Hapus Semua
            </button>
          </div>

          {files.map((file, idx) => {
            const key = `${file.name}-${file.size}-${file.lastModified}`;
            const pages = pdfPageCounts[key];
            const thumb = imagePreviews[key];

            return (
              <div key={`${key}-${idx}`} className="file-item">
                <div className="file-item-info">
                  {thumb ? (
                    <img src={thumb} alt={file.name} className="file-thumb" />
                  ) : (
                    <span
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 6,
                        background: 'var(--surface-muted)',
                        display: 'grid',
                        placeItems: 'center',
                        color: tool.accent,
                        flexShrink: 0,
                      }}
                    >
                      <FileText size={18} />
                    </span>
                  )}

                  <div style={{ minWidth: 0 }}>
                    <div className="file-name" title={file.name}>
                      {file.name}
                    </div>
                    <div className="file-meta">
                      {formatBytes(file.size)}
                      {typeof pages === 'number' ? ` • ${pages} halaman` : ''}
                    </div>
                  </div>
                </div>

                <div className="file-actions">
                  {tool.multiple && files.length > 1 && (
                    <>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={idx === 0}
                        title="Pindah ke atas"
                        onClick={() => onMoveFile(idx, -1)}
                      >
                        <ArrowUp size={15} />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={idx === files.length - 1}
                        title="Pindah ke bawah"
                        onClick={() => onMoveFile(idx, 1)}
                      >
                        <ArrowDown size={15} />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="Hapus file"
                    onClick={() => onRemoveFile(idx)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
