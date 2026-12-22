import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Download, FileCode2, FolderArchive, X } from 'lucide-react';
import {
  EXPORT_QUALITY_PRESETS,
  exportFlipbook,
  triggerBrowserBlobDownload,
} from '../exporter';
import type {
  ExportFormat,
  ExportMode,
  ExportProgress,
  ExportQuality,
  SaveExportFn,
} from '../types';

interface ExportModalProps {
  open: boolean;
  doc: PDFDocumentProxy | null;
  defaultTitle: string;
  aspectRatio: number;
  pageCount: number;
  onClose: () => void;
  onSaveExport?: SaveExportFn;
  onNotify?: (message: string) => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  doc,
  defaultTitle,
  aspectRatio,
  pageCount,
  onClose,
  onSaveExport,
  onNotify,
}) => {
  const [title, setTitle] = useState(defaultTitle);
  const [mode, setMode] = useState<ExportMode>(pageCount > 24 ? 'zip' : 'single-html');
  const [format, setFormat] = useState<ExportFormat>('webp');
  const [quality, setQuality] = useState<ExportQuality>('medium');
  const [includeSound, setIncludeSound] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open) {
      setTitle(defaultTitle);
      setMode(pageCount > 24 ? 'zip' : 'single-html');
      setError(null);
      setProgress(null);
    }
  }, [open, defaultTitle, pageCount]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  if (!open || !doc) return null;

  const handleStartExport = async () => {
    const controller = new AbortController();
    abortRef.current = controller;
    setExporting(true);
    setError(null);
    setProgress({
      phase: 'rendering',
      currentPage: 0,
      totalPages: pageCount,
      message: 'Starting export…',
    });

    try {
      const result = await exportFlipbook(
        doc,
        aspectRatio,
        {
          mode,
          format,
          quality,
          title: title.trim() || defaultTitle,
          includeSound,
        },
        (p) => setProgress(p),
        controller.signal
      );

      if (onSaveExport) {
        await onSaveExport(result.blob, result.fileName);
      } else {
        triggerBrowserBlobDownload(result.blob, result.fileName);
      }

      onNotify?.(`Exported ${result.fileName}`);
      onClose();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setError('Export cancelled.');
      } else {
        setError(err instanceof Error ? err.message : 'Export failed.');
      }
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    if (exporting) {
      abortRef.current?.abort();
    } else {
      onClose();
    }
  };

  const percent =
    progress && progress.totalPages > 0
      ? Math.round((progress.currentPage / progress.totalPages) * 100)
      : 0;

  return (
    <div className="fb-modal-backdrop" onClick={() => !exporting && onClose()}>
      <div
        className="fb-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Export HTML5 Flipbook"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fb-modal-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Download size={15} strokeWidth={1.75} color="var(--fb-text-muted)" />
            Export HTML5 Flipbook
          </span>
          <button
            type="button"
            className="fb-btn"
            disabled={exporting}
            onClick={onClose}
            aria-label="Close export modal"
          >
            <X size={16} />
          </button>
        </div>

        <div className="fb-modal-body">
          <div className="fb-field">
            <label className="fb-label" htmlFor="fb-export-title">
              Flipbook Title
            </label>
            <input
              id="fb-export-title"
              type="text"
              className="fb-input"
              value={title}
              disabled={exporting}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className="fb-field">
            <span className="fb-label">Package</span>
            <div className="fb-choice-grid">
              <button
                type="button"
                className={`fb-choice-card${mode === 'single-html' ? ' active' : ''}`}
                disabled={exporting}
                onClick={() => setMode('single-html')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 500 }}>
                  <FileCode2 size={14} strokeWidth={1.75} /> Single .html
                </span>
                <span className="fb-choice-sub">Inlined base64 assets</span>
              </button>
              <button
                type="button"
                className={`fb-choice-card${mode === 'zip' ? ' active' : ''}`}
                disabled={exporting}
                onClick={() => setMode('zip')}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 500 }}>
                  <FolderArchive size={14} strokeWidth={1.75} /> .zip archive
                </span>
                <span className="fb-choice-sub">Static index + pages/</span>
              </button>
            </div>
          </div>

          <div className="fb-field">
            <span className="fb-label">Format</span>
            <div className="fb-choice-grid">
              <button
                type="button"
                className={`fb-choice-card${format === 'webp' ? ' active' : ''}`}
                disabled={exporting}
                onClick={() => setFormat('webp')}
              >
                <span style={{ fontWeight: 500 }}>WebP</span>
                <span className="fb-choice-sub">Compact lossless/lossy</span>
              </button>
              <button
                type="button"
                className={`fb-choice-card${format === 'jpeg' ? ' active' : ''}`}
                disabled={exporting}
                onClick={() => setFormat('jpeg')}
              >
                <span style={{ fontWeight: 500 }}>JPEG</span>
                <span className="fb-choice-sub">Standard compatibility</span>
              </button>
            </div>
          </div>

          <div className="fb-field">
            <span className="fb-label">Resolution</span>
            <div className="fb-choice-grid three">
              {(['low', 'medium', 'high'] as ExportQuality[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  className={`fb-choice-card${quality === q ? ' active' : ''}`}
                  disabled={exporting}
                  onClick={() => setQuality(q)}
                >
                  <span style={{ fontWeight: 500, textTransform: 'capitalize' }}>{q}</span>
                  <span className="fb-choice-sub">{EXPORT_QUALITY_PRESETS[q].maxDimension}px</span>
                </button>
              ))}
            </div>
          </div>

          <label className="fb-checkbox-row">
            <input
              type="checkbox"
              checked={includeSound}
              disabled={exporting}
              onChange={(e) => setIncludeSound(e.target.checked)}
            />
            <span>Include page-turn audio toggle (muted by default)</span>
          </label>

          {exporting && progress && (
            <div className="fb-field" style={{ gap: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontFamily: 'var(--fb-font-mono)' }}>
                <span style={{ color: 'var(--fb-text-secondary)' }}>{progress.message}</span>
                <span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--fb-text-muted)' }}>
                  {percent}%
                </span>
              </div>
              <div className="fb-progress-track">
                <div className="fb-progress-bar" style={{ width: `${Math.max(4, percent)}%` }} />
              </div>
            </div>
          )}

          {error && (
            <div className="fb-error-banner" style={{ marginTop: 0 }}>
              <span>{error}</span>
            </div>
          )}
        </div>

        <div className="fb-modal-footer">
          <button type="button" className="fb-btn" onClick={handleCancel}>
            {exporting ? 'Cancel Export' : 'Close'}
          </button>
          <button
            type="button"
            className="fb-btn primary"
            disabled={exporting}
            onClick={handleStartExport}
          >
            <Download size={14} />
            {exporting ? 'Exporting…' : mode === 'zip' ? 'Export .zip' : 'Export .html'}
          </button>
        </div>
      </div>
    </div>
  );
};
