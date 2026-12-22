import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FileUp,
  Folder,
  Moon,
  Sun,
} from 'lucide-react';
import { formatBytes, formatDisplayTitle, formatExpiryLabel } from '../storage';
import type { ExpiryPolicy, FlipbookMeta, ThemeMode } from '../types';

interface UploadScreenProps {
  loading: boolean;
  progress: number;
  progressMessage: string;
  error: string | null;
  recentDocs: FlipbookMeta[];
  defaultExpiry: ExpiryPolicy;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onDefaultExpiryChange: (policy: ExpiryPolicy) => void;
  onSelectFile: (file: File) => void;
  onOpenRecent: (id: string) => void;
  onOpenLibrary: () => void;
  subtitle?: string;
}

export const UploadScreen: React.FC<UploadScreenProps> = ({
  loading,
  progress,
  progressMessage,
  error,
  recentDocs,
  defaultExpiry,
  theme,
  onToggleTheme,
  onDefaultExpiryChange,
  onSelectFile,
  onOpenRecent,
  onOpenLibrary,
  subtitle = 'Turn any PDF into a clean, interactive reader.',
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || loading) return;
    onSelectFile(files[0]);
  };

  return (
    <div className="fb-upload-screen">
      <header className="fb-topbar">
        <div className="fb-topbar-group">
          <div className="fb-brand">
            <BookOpen size={15} strokeWidth={1.75} />
            <span>Flipbook</span>
          </div>
        </div>
        <div className="fb-topbar-group">
          {recentDocs.length > 0 && (
            <button
              type="button"
              className="fb-pill fb-pill-btn"
              onClick={onOpenLibrary}
            >
              <Folder size={13} strokeWidth={1.75} />
              <span>Library</span>
              <span className="fb-count-mono">{recentDocs.length}</span>
            </button>
          )}
          <button
            type="button"
            className="fb-pill fb-pill-btn"
            style={{ width: 30, padding: 0, justifyContent: 'center' }}
            onClick={onToggleTheme}
            aria-label="Toggle light or dark theme"
            title="Toggle theme"
          >
            {theme === 'dark' ? (
              <Sun size={14} strokeWidth={1.75} />
            ) : (
              <Moon size={14} strokeWidth={1.75} />
            )}
          </button>
        </div>
      </header>

      <main className="fb-upload-inner">
        <div className="fb-upload-header">
          <h1 className="fb-upload-title">Flipbook</h1>
          <p className="fb-upload-subtitle">{subtitle}</p>
        </div>

        <div className="fb-upload-panel">
          <div
            role="button"
            tabIndex={0}
            className={`fb-dropzone${dragging ? ' dragging' : ''}`}
            onClick={() => !loading && inputRef.current?.click()}
            onKeyDown={(e) => {
              if (!loading && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!loading) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              handleFiles(e.dataTransfer.files);
            }}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,application/pdf"
              style={{ display: 'none' }}
              onChange={(e) => {
                handleFiles(e.target.files);
                e.target.value = '';
              }}
            />

            <div className="fb-drop-icon">
              <FileUp size={16} strokeWidth={1.75} />
            </div>

            {loading ? (
              <>
                <p className="fb-drop-title">Preparing reader…</p>
                <div className="fb-progress-wrap">
                  <div className="fb-progress-track">
                    <div
                      className="fb-progress-bar"
                      style={{ width: `${Math.round(Math.max(4, Math.min(100, progress * 100)))}%` }}
                    />
                  </div>
                  <span className="fb-progress-text">{progressMessage}</span>
                </div>
              </>
            ) : (
              <div className="fb-drop-copy">
                <p className="fb-drop-title">Drop a PDF here, or click to browse</p>
                <p className="fb-drop-hint">PDF files supported &middot; Saved privately in your browser</p>
              </div>
            )}
          </div>

          {!loading && (
            <div className="fb-upload-options">
              <label htmlFor="fb-default-expiry" className="fb-upload-option-label">
                Auto-clear
              </label>
              <select
                id="fb-default-expiry"
                className="fb-select"
                value={defaultExpiry}
                onChange={(e) => onDefaultExpiryChange(e.target.value as ExpiryPolicy)}
              >
                <option value="session">After this session</option>
                <option value="24h">After 24 hours</option>
                <option value="manual">Keep until removed</option>
              </select>
            </div>
          )}
        </div>

        {error && (
          <div className="fb-error-banner" role="alert">
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        {recentDocs.length > 0 && (
          <section className="fb-recent-section" aria-label="Recent documents">
            <div className="fb-recent-header">
              <span className="fb-section-label">Recent</span>
              <button
                type="button"
                className="fb-text-action"
                onClick={onOpenLibrary}
              >
                Manage storage
              </button>
            </div>
            <div className="fb-recent-grid">
              {recentDocs.slice(0, 4).map((doc) => {
                const displayTitle = formatDisplayTitle(doc.title);
                return (
                  <div
                    key={doc.id}
                    role="button"
                    tabIndex={0}
                    className="fb-lib-card fb-lib-card-col"
                    onClick={() => onOpenRecent(doc.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenRecent(doc.id);
                      }
                    }}
                  >
                    <div className="fb-lib-cover">
                      {doc.coverDataUrl ? (
                        <img src={doc.coverDataUrl} alt={displayTitle} />
                      ) : (
                        <BookOpen size={20} strokeWidth={1.5} />
                      )}
                    </div>
                    <div className="fb-lib-meta">
                      <div className="fb-lib-title" title={doc.fileName}>
                        {displayTitle}
                      </div>
                      <div className="fb-lib-info">
                        p. {doc.lastPage}/{doc.pageCount} &middot; {formatBytes(doc.fileSize)}
                      </div>
                      <div className="fb-lib-info fb-lib-info-muted">
                        {formatExpiryLabel(doc)}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
};
