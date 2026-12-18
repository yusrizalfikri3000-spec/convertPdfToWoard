import type { CSSProperties } from 'react';
import {
  AlignLeft,
  FileImage,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FileType,
  Image,
  Layers,
  Minimize2,
  Scissors,
} from 'lucide-react';
import { TOOLS } from '../toolsRegistry';
import type { ToolCategory, ToolDefinition, ToolId } from '../types/converter';

interface ToolGridProps {
  tools: ToolDefinition[];
  activeToolId: ToolId;
  activeCategory: ToolCategory;
  onSelectCategory: (cat: ToolCategory) => void;
  onSelectTool: (id: ToolId) => void;
}

const CATEGORIES: { id: ToolCategory; label: string }[] = [
  { id: 'all', label: 'Semua Alat' },
  { id: 'from-pdf', label: 'Dari PDF' },
  { id: 'to-pdf', label: 'Ke PDF' },
  { id: 'organize-pdf', label: 'Atur PDF' },
  { id: 'image-text', label: 'Gambar & Teks' },
];

export function renderToolIcon(id: ToolId, size = 20) {
  switch (id) {
    case 'pdf-to-word':
      return <FileText size={size} />;
    case 'pdf-to-excel':
      return <FileSpreadsheet size={size} />;
    case 'pdf-to-image':
      return <Image size={size} />;
    case 'image-to-pdf':
      return <FileImage size={size} />;
    case 'word-to-pdf':
      return <FileType size={size} />;
    case 'excel-to-pdf':
      return <FilePlus2 size={size} />;
    case 'merge-pdf':
      return <Layers size={size} />;
    case 'split-pdf':
      return <Scissors size={size} />;
    case 'pdf-to-text':
      return <AlignLeft size={size} />;
    case 'image-convert':
      return <Minimize2 size={size} />;
  }
}

function countToolsInCategory(cat: ToolCategory): number {
  if (cat === 'all') return TOOLS.length;
  return TOOLS.filter((t) => t.category === cat).length;
}

export function ToolGrid({
  tools,
  activeToolId,
  activeCategory,
  onSelectCategory,
  onSelectTool,
}: ToolGridProps) {
  return (
    <section aria-label="Pilihan alat konversi">
      <div className="category-bar">
        <div className="category-tabs">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`tab-btn ${activeCategory === cat.id ? 'active' : ''}`}
              onClick={() => onSelectCategory(cat.id)}
            >
              <span>{cat.label}</span>
              <span className="tab-count">{countToolsInCategory(cat.id)}</span>
            </button>
          ))}
        </div>
      </div>

      {tools.length === 0 ? (
        <div
          style={{
            textAlign: 'center',
            padding: '32px 16px',
            color: 'var(--text-muted)',
            background: 'var(--surface)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border)',
            marginBottom: '28px',
          }}
        >
          Tidak ada alat yang cocok dengan pencarian Anda. Coba kata kunci seperti{' '}
          <strong>PDF</strong>, <strong>Word</strong>, <strong>Excel</strong>, atau{' '}
          <strong>JPG</strong>.
        </div>
      ) : (
        <div className="tools-grid">
          {tools.map((tool) => {
            const isActive = tool.id === activeToolId;
            const style = {
              '--tool-accent': tool.accent,
              '--tool-accent-soft': tool.accentSoft,
            } as CSSProperties;

            return (
              <button
                key={tool.id}
                type="button"
                className={`tool-card ${isActive ? 'active' : ''}`}
                style={style}
                onClick={() => onSelectTool(tool.id)}
              >
                <div className="tool-card-top">
                  <span className="tool-icon-box">{renderToolIcon(tool.id)}</span>
                  <span className="tool-flow-badge">
                    {tool.fromLabel} → {tool.toLabel}
                  </span>
                </div>
                <div className="tool-card-title-row">
                  <h3>{tool.title}</h3>
                  {tool.popular && <span className="popular-pill">Populer</span>}
                </div>
                <p>{tool.description}</p>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
