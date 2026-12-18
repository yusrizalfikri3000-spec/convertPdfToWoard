import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { ArrowRight, CheckCircle2, Cpu, Layers, Loader2, Lock, Sparkles } from 'lucide-react';
import { Dropzone } from './components/Dropzone';
import { Header } from './components/Header';
import { HistorySection } from './components/HistorySection';
import { ResultPanel } from './components/ResultPanel';
import { renderToolIcon, ToolGrid } from './components/ToolGrid';
import { DEFAULT_OPTIONS, ToolOptionsPanel } from './components/ToolOptionsPanel';
import type { ConverterOptionsState } from './components/ToolOptionsPanel';
import { getBackendStatus } from './converters/officeApi';
import type { BackendEngineKind } from './converters/officeApi';
import { getPdfPageCount } from './converters/pdfCore';
import { runConversion } from './converters/runConversion';
import { getToolById, suggestToolsForFile, TOOLS } from './toolsRegistry';
import type {
  ConversionResult,
  HistoryItem,
  ToolCategory,
  ToolDefinition,
  ToolId,
} from './types/converter';

function fileKey(file: File): string {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function isFileCompatibleWithTool(file: File, tool: ToolDefinition): boolean {
  const name = file.name.toLowerCase();
  if (tool.accept.includes('.pdf') && (name.endsWith('.pdf') || file.type === 'application/pdf')) {
    return true;
  }
  if (tool.accept.includes('.docx') && name.endsWith('.docx')) {
    return true;
  }
  if (
    tool.accept.includes('.xlsx') &&
    (name.endsWith('.xlsx') || name.endsWith('.xls') || name.endsWith('.csv'))
  ) {
    return true;
  }
  if (
    tool.accept.includes('image/') &&
    (file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/.test(name))
  ) {
    return true;
  }
  return false;
}

export function App() {
  const [activeToolId, setActiveToolId] = useState<ToolId>('pdf-to-word');
  const [activeCategory, setActiveCategory] = useState<ToolCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [files, setFiles] = useState<File[]>([]);
  const [pdfPageCounts, setPdfPageCounts] = useState<Record<string, number>>({});
  const [imagePreviews, setImagePreviews] = useState<Record<string, string>>({});
  const [options, setOptions] = useState<ConverterOptionsState>(DEFAULT_OPTIONS);

  const [isConverting, setIsConverting] = useState(false);
  const [progress, setProgress] = useState({ percent: 0, message: '' });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [suggestedTools, setSuggestedTools] = useState<ToolDefinition[] | null>(null);
  const [result, setResult] = useState<ConversionResult | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [backendEngine, setBackendEngine] = useState<BackendEngineKind>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('mudahsaja-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('mudahsaja-theme', theme);
    } catch {
      // ignore storage failure
    }
  }, [theme]);

  useEffect(() => {
    void getBackendStatus().then((s) => setBackendEngine(s.engine));
  }, []);

  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const activeTool = useMemo(() => getToolById(activeToolId), [activeToolId]);

  const filteredTools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TOOLS.filter((t) => {
      const catMatch = activeCategory === 'all' || t.category === activeCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.shortTitle.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.fromLabel.toLowerCase().includes(q) ||
        t.toLabel.toLowerCase().includes(q)
      );
    });
  }, [activeCategory, searchQuery]);

  // Revoke previous image thumbnail URLs when files change
  useEffect(() => {
    return () => {
      Object.values(imagePreviews).forEach((url) => URL.revokeObjectURL(url));
    };
  }, [imagePreviews]);

  const inspectAddedFiles = async (addedFiles: File[]) => {
    const newImageMap: Record<string, string> = {};
    for (const file of addedFiles) {
      const k = fileKey(file);
      if (file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(file.name)) {
        newImageMap[k] = URL.createObjectURL(file);
      }
      if (file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf') {
        try {
          const pages = await getPdfPageCount(file);
          setPdfPageCounts((prev) => ({ ...prev, [k]: pages }));
        } catch {
          // Ignore preview page-count failure; conversion will surface concrete errors
        }
      }
    }
    if (Object.keys(newImageMap).length > 0) {
      setImagePreviews((prev) => ({ ...prev, ...newImageMap }));
    }
  };

  const handleSelectTool = (toolId: ToolId, keepFiles = false) => {
    setActiveToolId(toolId);
    setErrorMsg(null);
    setSuggestedTools(null);
    setResult(null);
    setProgress({ percent: 0, message: '' });
    if (!keepFiles) {
      setFiles([]);
    }
    workspaceRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleFilesSelected = (incoming: File[]) => {
    setErrorMsg(null);
    setResult(null);
    setSuggestedTools(null);

    const first = incoming[0];
    if (first && !isFileCompatibleWithTool(first, activeTool)) {
      const matches = suggestToolsForFile(first);
      setFiles(incoming.slice(0, activeTool.multiple ? undefined : 1));
      setSuggestedTools(matches);
      void inspectAddedFiles(incoming);
      return;
    }

    if (activeTool.multiple) {
      setFiles((prev) => [...prev, ...incoming]);
      void inspectAddedFiles(incoming);
    } else {
      const single = [incoming[0]];
      setFiles(single);
      void inspectAddedFiles(single);
    }
  };

  const handleRemoveFile = (index: number) => {
    setFiles((prev) => prev.filter((_, idx) => idx !== index));
    setResult(null);
  };

  const handleMoveFile = (index: number, direction: -1 | 1) => {
    setFiles((prev) => {
      const next = [...prev];
      const target = index + direction;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const handleOptionChange = <K extends keyof ConverterOptionsState>(
    key: K,
    value: ConverterOptionsState[K]
  ) => {
    setOptions((prev) => ({ ...prev, [key]: value }));
  };

  const handleConvert = async () => {
    if (files.length === 0 || isConverting) return;

    setIsConverting(true);
    setErrorMsg(null);
    setResult(null);
    setProgress({ percent: 4, message: 'Memulai proses konversi...' });

    try {
      const convResult = await runConversion(activeToolId, files, options, (percent, message) => {
        setProgress({ percent, message });
      });
      setResult(convResult);

      const historyUrl = URL.createObjectURL(convResult.blob);
      const sourceLabel =
        files.length === 1 ? files[0].name : `${files[0].name} (+${files.length - 1} file)`;

      setHistory((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          toolId: activeToolId,
          sourceName: sourceLabel,
          outputName: convResult.filename,
          sizeBytes: convResult.blob.size,
          timestamp: Date.now(),
          url: historyUrl,
          summary: convResult.summary,
        },
        ...prev.slice(0, 14),
      ]);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Terjadi kesalahan saat mengonversi file. Pastikan file tidak rusak atau terenkripsi.';
      setErrorMsg(message);
    } finally {
      setIsConverting(false);
    }
  };

  const firstPdfPageCount =
    files[0] && typeof pdfPageCounts[fileKey(files[0])] === 'number'
      ? pdfPageCounts[fileKey(files[0])]
      : null;

  const workspaceStyle = {
    '--tool-accent': activeTool.accent,
    '--tool-accent-soft': activeTool.accentSoft,
  } as CSSProperties;

  const currentStep = result ? 3 : files.length > 0 ? 2 : 1;

  return (
    <div className="app-shell">
      <Header
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        backendEngine={backendEngine}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onResetHome={() => {
          setActiveCategory('all');
          setSearchQuery('');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />

      <main className="main-container">
        <section className="hero">
          <span className="hero-badge">
            <Sparkles size={14} />
            <span>Workspace Konversi Dokumen Profesional</span>
          </span>
          <h1>
            Konversi PDF, Word, Excel &amp; Gambar{' '}
            <span className="hero-gradient-text">dengan Presisi Tinggi</span>
          </h1>
          <p>
            Solusi lengkap untuk mengubah, menggabungkan, dan memisahkan dokumen kerja harian Anda — cepat, rapi, dan 100% privat di perangkat Anda.
          </p>

          <div className="hero-quick-bar">
            {(['pdf-to-word', 'pdf-to-excel', 'pdf-to-image', 'merge-pdf'] as ToolId[]).map((qid) => {
              const qt = getToolById(qid);
              return (
                <button
                  key={qid}
                  type="button"
                  className="quick-chip"
                  onClick={() => handleSelectTool(qid, false)}
                >
                  {renderToolIcon(qid, 14)}
                  <span>{qt.shortTitle}</span>
                </button>
              );
            })}
          </div>

          <div className="trust-strip">
            <span className="trust-item">
              <Layers size={14} />
              <span>10 Alat Dokumen Lengkap</span>
            </span>
            <span className="trust-item">
              <Cpu size={14} />
              <span>
                {backendEngine === 'microsoft-office-com'
                  ? 'Didukung Microsoft Office Engine'
                  : backendEngine === 'cloud-pdf2docx'
                  ? 'Didukung Cloud Engine (pdf2docx)'
                  : 'Pemrosesan Lokal Cepat'}
              </span>
            </span>
            <span className="trust-item">
              <Lock size={14} />
              <span>Tanpa Upload ke Cloud &amp; Tanpa Watermark</span>
            </span>
          </div>
        </section>

        <ToolGrid
          tools={filteredTools}
          activeToolId={activeToolId}
          activeCategory={activeCategory}
          onSelectCategory={setActiveCategory}
          onSelectTool={(id) => handleSelectTool(id, false)}
        />

        <section
          ref={workspaceRef}
          className="workspace-card"
          style={workspaceStyle}
          aria-label={`Area kerja ${activeTool.title}`}
        >
          <div className="workspace-accent-bar" />
          <div className="workspace-header">
            <div className="workspace-title-group">
              <span className="tool-icon-box">{renderToolIcon(activeTool.id, 22)}</span>
              <div>
                <h2 style={{ fontSize: '1.16rem', fontWeight: 800 }}>{activeTool.title}</h2>
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  {activeTool.description}
                </p>
              </div>
            </div>

            <div className="workflow-steps" aria-label="Tahapan konversi">
              <span className={`workflow-step ${currentStep === 1 ? 'active' : ''}`}>
                1. Unggah File
              </span>
              <span>→</span>
              <span className={`workflow-step ${currentStep === 2 ? 'active' : ''}`}>
                2. Atur &amp; Konversi
              </span>
              <span>→</span>
              <span className={`workflow-step ${currentStep === 3 ? 'active' : ''}`}>
                {currentStep === 3 && <CheckCircle2 size={13} />}
                <span>3. Unduh</span>
              </span>
            </div>
          </div>

          <div className="workspace-body">
            <div>
              <Dropzone
                tool={activeTool}
                files={files}
                pdfPageCounts={pdfPageCounts}
                imagePreviews={imagePreviews}
                onFilesSelected={handleFilesSelected}
                onRemoveFile={handleRemoveFile}
                onMoveFile={handleMoveFile}
                onClearAll={() => {
                  setFiles([]);
                  setResult(null);
                  setErrorMsg(null);
                  setSuggestedTools(null);
                }}
              />

              {suggestedTools && suggestedTools.length > 0 && (
                <div className="alert alert-info">
                  <div>
                    <strong>Format file cocok dengan alat lain:</strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                      {suggestedTools.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          className="btn btn-secondary"
                          style={{ padding: '5px 10px', fontSize: '0.78rem' }}
                          onClick={() => handleSelectTool(st.id, true)}
                        >
                          Beralih ke {st.shortTitle}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="alert alert-error" role="alert">
                  <span>{errorMsg}</span>
                </div>
              )}

              {isConverting && (
                <div className="progress-wrap">
                  <div className="progress-head">
                    <span>{progress.message || 'Memproses...'}</span>
                    <span>{progress.percent}%</span>
                  </div>
                  <div className="progress-bar-track">
                    <div
                      className="progress-bar-fill"
                      style={{ width: `${Math.max(4, progress.percent)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <ToolOptionsPanel
                toolId={activeToolId}
                options={options}
                onChange={handleOptionChange}
                totalPdfPages={firstPdfPageCount}
              />

              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={files.length === 0 || isConverting}
                onClick={handleConvert}
              >
                {isConverting ? (
                  <>
                    <Loader2 size={18} style={{ animation: 'spin 1s linear infinite' }} />
                    <span>Sedang Mengonversi...</span>
                  </>
                ) : (
                  <>
                    <span>Konversi Sekarang ({activeTool.toLabel})</span>
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </div>
          </div>

          {result && <ResultPanel result={result} />}
        </section>

        <HistorySection
          items={history}
          onClear={() => {
            history.forEach((h) => URL.revokeObjectURL(h.url));
            setHistory([]);
          }}
        />
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <div>
            <strong>MudahSaja Studio</strong> — Konverter PDF, Word, Excel &amp; Gambar lokal yang aman dan cepat.
          </div>
          <div className="footer-links">
            {(['pdf-to-word', 'pdf-to-excel', 'pdf-to-image', 'word-to-pdf', 'merge-pdf'] as ToolId[]).map((fid) => (
              <button
                key={fid}
                type="button"
                className="footer-link-btn"
                onClick={() => handleSelectTool(fid, false)}
              >
                {getToolById(fid).shortTitle}
              </button>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;
