import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Minimize2,
  Moon,
  Sun,
} from 'lucide-react';
import { pageTurnAudio } from '../audio';
import {
  cleanFileTitle,
  extractPdfMetadata,
  loadPdfDocument,
  renderCoverDataUrl,
} from '../pdfEngine';
import {
  clearAllFlipbooks,
  computeExpiresAt,
  deleteFlipbook,
  formatDisplayTitle,
  getFlipbookData,
  getFlipbookMeta,
  getPreferredTheme,
  getSessionId,
  getStorageStats,
  listFlipbooks,
  saveFlipbook,
  setPreferredTheme,
  toggleFlipbookBookmark,
  updateFlipbookExpiry,
  updateFlipbookProgress,
} from '../storage';
import type {
  ExpiryPolicy,
  FlipbookMeta,
  OutlineItem,
  SaveExportFn,
  SpreadMode,
  StorageStats,
  ThemeMode,
} from '../types';
import { ExportModal } from './ExportModal';
import { FlipbookViewer, type FlipbookViewerHandle } from './FlipbookViewer';
import { FloatingToolbar } from './FloatingToolbar';
import { LibraryDrawer } from './LibraryDrawer';
import { OutlineDrawer } from './OutlineDrawer';
import { ThumbnailDrawer } from './ThumbnailDrawer';
import { UploadScreen } from './UploadScreen';

export interface FlipbookAppProps {
  /**
   * Optional PDF source to load immediately on mount (used by Firefox extension).
   */
  initialDocId?: string | null;
  initialPdfBytes?: ArrayBuffer | null;
  initialFileName?: string;
  initialSourceUrl?: string;
  initialError?: string | null;
  initialLoadingMessage?: string | null;
  /**
   * Optional custom export handler (e.g. browser.downloads.download in Firefox extension).
   */
  onSaveExport?: SaveExportFn;
  /**
   * Whether to enforce sessionStorage-based expiry checks on IndexedDB listing.
   * Keep true for the web app; set false in extension contexts.
   */
  enforceSessionExpiry?: boolean;
  defaultExpiryPolicy?: ExpiryPolicy;
  uploadSubtitle?: string;
}

function generateDocId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `doc-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export const FlipbookApp: React.FC<FlipbookAppProps> = ({
  initialDocId = null,
  initialPdfBytes = null,
  initialFileName = 'document.pdf',
  initialSourceUrl,
  initialError = null,
  initialLoadingMessage = null,
  onSaveExport,
  enforceSessionExpiry = true,
  defaultExpiryPolicy = '24h',
  uploadSubtitle,
}) => {
  const viewerRef = useRef<FlipbookViewerHandle | null>(null);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
  const handledInitialRef = useRef(false);

  const [theme, setTheme] = useState<ThemeMode>('dark');
  const [library, setLibrary] = useState<FlipbookMeta[]>([]);
  const [storageStats, setStorageStats] = useState<StorageStats>({
    usage: 0,
    quota: 0,
    count: 0,
  });
  const [defaultExpiry, setDefaultExpiry] = useState<ExpiryPolicy>(defaultExpiryPolicy);

  // Active document state
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [activeMeta, setActiveMeta] = useState<FlipbookMeta | null>(null);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [currentPage, setCurrentPage] = useState(1);

  // Loading & errors
  const [loading, setLoading] = useState(Boolean(initialLoadingMessage));
  const [progress, setProgress] = useState(0);
  const [progressMessage, setProgressMessage] = useState(initialLoadingMessage ?? '');
  const [error, setError] = useState<string | null>(initialError);

  // UI state
  const [zoom, setZoom] = useState(1);
  const [spreadMode, setSpreadMode] = useState<SpreadMode>('auto');
  const [effectiveDouble, setEffectiveDouble] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [zenExitVisible, setZenExitVisible] = useState(false);
  const zenHideTimerRef = useRef<number | null>(null);
  const [thumbsOpen, setThumbsOpen] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3000);
  }, []);

  const refreshLibrary = useCallback(async () => {
    const [items, stats] = await Promise.all([
      listFlipbooks({ enforceSessionExpiry }),
      getStorageStats(),
    ]);
    setLibrary(items);
    setStorageStats(stats);
  }, [enforceSessionExpiry]);

  // Apply theme attribute
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Load saved theme + library on mount
  useEffect(() => {
    void getPreferredTheme().then(setTheme);
    void refreshLibrary();
  }, [refreshLibrary]);

  // Sync Zen mode when native browser fullscreen changes (e.g. user presses Esc)
  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setZenMode(false);
        setZenExitVisible(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Show minimal exit button only when pointer approaches the top-right corner in Zen mode
  useEffect(() => {
    if (!zenMode) {
      setZenExitVisible(false);
      if (zenHideTimerRef.current !== null) {
        window.clearTimeout(zenHideTimerRef.current);
        zenHideTimerRef.current = null;
      }
      return;
    }

    const onMouseMove = (e: MouseEvent) => {
      const inCorner = e.clientX >= window.innerWidth - 150 && e.clientY <= 104;
      if (inCorner) {
        setZenExitVisible(true);
        if (zenHideTimerRef.current !== null) {
          window.clearTimeout(zenHideTimerRef.current);
        }
        zenHideTimerRef.current = window.setTimeout(() => {
          setZenExitVisible(false);
        }, 1800);
      } else {
        setZenExitVisible(false);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      if (zenHideTimerRef.current !== null) {
        window.clearTimeout(zenHideTimerRef.current);
        zenHideTimerRef.current = null;
      }
    };
  }, [zenMode]);

  // Sync page-turn audio preference (muted by default)
  useEffect(() => {
    pageTurnAudio.setEnabled(soundEnabled);
  }, [soundEnabled]);

  const closeCurrentPdf = useCallback(async () => {
    const prev = pdfDocRef.current;
    pdfDocRef.current = null;
    setPdfDoc(null);
    setActiveMeta(null);
    setOutline([]);
    setCurrentPage(1);
    setZoom(1);
    setZenMode(false);
    setZenExitVisible(false);
    setThumbsOpen(false);
    setOutlineOpen(false);
    setExportOpen(false);
    if (prev) {
      try {
        await prev.destroy();
      } catch {
        // Ignore teardown errors
      }
    }
  }, []);

  const openFromBytes = useCallback(
    async (
      bytes: ArrayBuffer,
      fileName: string,
      options?: {
        existingMeta?: FlipbookMeta;
        sourceUrl?: string;
        expiryPolicy?: ExpiryPolicy;
      }
    ) => {
      setLoading(true);
      setError(null);
      setProgress(0.05);
      setProgressMessage('Validating PDF file…');

      try {
        const doc = await loadPdfDocument(bytes, (fraction, message) => {
          setProgress(fraction);
          setProgressMessage(message);
        });

        const fallbackTitle = cleanFileTitle(fileName);
        const info = await extractPdfMetadata(doc, fallbackTitle);

        let meta: FlipbookMeta;
        if (options?.existingMeta) {
          meta = {
            ...options.existingMeta,
            lastOpenedAt: Date.now(),
            pageCount: info.pageCount,
            width: info.width,
            height: info.height,
            aspectRatio: info.aspectRatio,
          };
        } else {
          setProgress(0.88);
          setProgressMessage('Generating cover thumbnail…');
          const coverDataUrl = await renderCoverDataUrl(doc).catch(() => '');
          const now = Date.now();
          const policy = options?.expiryPolicy ?? defaultExpiry;
          meta = {
            id: generateDocId(),
            title: info.title,
            fileName,
            fileSize: bytes.byteLength,
            pageCount: info.pageCount,
            width: info.width,
            height: info.height,
            aspectRatio: info.aspectRatio,
            lastPage: 1,
            bookmarks: [],
            createdAt: now,
            lastOpenedAt: now,
            expiryPolicy: policy,
            expiresAt: computeExpiresAt(policy, now),
            sessionId: policy === 'session' ? getSessionId() : undefined,
            coverDataUrl,
            sourceUrl: options?.sourceUrl,
          };
        }

        setProgress(0.95);
        setProgressMessage('Saving to local browser storage…');
        try {
          if (!options?.existingMeta) {
            await saveFlipbook(meta, bytes);
          } else {
            await updateFlipbookProgress(meta.id, meta.lastPage);
          }
          await refreshLibrary();
        } catch {
          // Storage quota exceeded — still let the user read the PDF in memory!
          showToast('Opened in memory (browser storage quota full)');
        }

        // Destroy previous PDF proxy cleanly
        if (pdfDocRef.current && pdfDocRef.current !== doc) {
          await pdfDocRef.current.destroy().catch(() => {});
        }
        pdfDocRef.current = doc;
        setPdfDoc(doc);
        setActiveMeta(meta);
        setOutline(info.outline);
        setCurrentPage(Math.max(1, Math.min(meta.pageCount, meta.lastPage)));
        setZoom(1);
        setProgress(1);
        setProgressMessage('Ready!');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load this PDF.');
      } finally {
        setLoading(false);
      }
    },
    [defaultExpiry, refreshLibrary, showToast]
  );

  const handleOpenSavedDoc = useCallback(
    async (id: string) => {
      setLoading(true);
      setError(null);
      setProgress(0.1);
      setProgressMessage('Loading from local IndexedDB…');
      try {
        const [meta, data] = await Promise.all([
          getFlipbookMeta(id),
          getFlipbookData(id),
        ]);
        if (!meta || !data) {
          throw new Error('This saved flipbook is no longer available in local storage.');
        }
        await openFromBytes(data, meta.fileName, { existingMeta: meta });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to open saved flipbook.');
        setLoading(false);
        await refreshLibrary();
      }
    },
    [openFromBytes, refreshLibrary]
  );

  // Sync external error / loading message (e.g. from Firefox extension URL fetch)
  useEffect(() => {
    if (initialError) {
      setError(initialError);
      setLoading(false);
    }
  }, [initialError]);

  useEffect(() => {
    if (initialLoadingMessage && !pdfDoc && !initialError) {
      setLoading(true);
      setProgress(0.25);
      setProgressMessage(initialLoadingMessage);
    }
  }, [initialLoadingMessage, pdfDoc, initialError]);

  // Handle initial PDF bytes or doc ID supplied by host app (Firefox extension)
  useEffect(() => {
    if (handledInitialRef.current) return;
    if (initialPdfBytes) {
      handledInitialRef.current = true;
      void openFromBytes(initialPdfBytes, initialFileName, { sourceUrl: initialSourceUrl });
    } else if (initialDocId) {
      handledInitialRef.current = true;
      void handleOpenSavedDoc(initialDocId);
    }
  }, [initialPdfBytes, initialDocId, initialFileName, initialSourceUrl, openFromBytes, handleOpenSavedDoc]);

  const handleSelectFile = useCallback(
    async (file: File) => {
      if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
        setError('Please select a valid PDF file (.pdf).');
        return;
      }
      const bytes = await file.arrayBuffer();
      await openFromBytes(bytes, file.name);
    },
    [openFromBytes]
  );

  const handlePageChange = useCallback(
    (nextPage: number) => {
      setCurrentPage(nextPage);
      if (activeMeta) {
        void updateFlipbookProgress(activeMeta.id, nextPage);
        setActiveMeta((prev) => (prev ? { ...prev, lastPage: nextPage } : prev));
      }
    },
    [activeMeta]
  );

  const handleTurnSound = useCallback(() => {
    pageTurnAudio.play();
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      void setPreferredTheme(next);
      return next;
    });
  }, []);

  const exitZenMode = useCallback(() => {
    setZenMode(false);
    setZenExitVisible(false);
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  const handleToggleZen = useCallback(() => {
    setZenMode((prev) => {
      const next = !prev;
      if (next) {
        setThumbsOpen(false);
        setOutlineOpen(false);
        setLibraryOpen(false);
        setExportOpen(false);
        if (!document.fullscreenElement) {
          void document.documentElement.requestFullscreen?.().catch(() => {});
        }
      } else {
        setZenExitVisible(false);
        if (document.fullscreenElement) {
          void document.exitFullscreen?.().catch(() => {});
        }
      }
      return next;
    });
  }, []);

  const handleToggleBookmark = useCallback(async () => {
    if (!activeMeta) return;
    const updated = await toggleFlipbookBookmark(activeMeta.id, currentPage);
    setActiveMeta((prev) => (prev ? { ...prev, bookmarks: updated } : prev));
    showToast(updated.includes(currentPage) ? `Bookmarked page ${currentPage}` : `Removed bookmark on page ${currentPage}`);
  }, [activeMeta, currentPage, showToast]);

  const handleDeleteDoc = useCallback(
    async (id: string) => {
      await deleteFlipbook(id);
      if (activeMeta?.id === id) {
        await closeCurrentPdf();
      }
      await refreshLibrary();
      showToast('Removed from local storage');
    },
    [activeMeta, closeCurrentPdf, refreshLibrary, showToast]
  );

  const handleChangeExpiry = useCallback(
    async (id: string, policy: ExpiryPolicy) => {
      const updated = await updateFlipbookExpiry(id, policy);
      if (updated && activeMeta?.id === id) {
        setActiveMeta(updated);
      }
      await refreshLibrary();
    },
    [activeMeta, refreshLibrary]
  );

  const handleClearAll = useCallback(async () => {
    await clearAllFlipbooks();
    await closeCurrentPdf();
    await refreshLibrary();
    showToast('Cleared all local storage');
  }, [closeCurrentPdf, refreshLibrary, showToast]);

  // Keyboard navigation
  useEffect(() => {
    if (!pdfDoc || exportOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        viewerRef.current?.flipNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        viewerRef.current?.flipPrev();
      } else if (e.key === 'Home') {
        e.preventDefault();
        viewerRef.current?.turnToPage(1);
      } else if (e.key === 'End') {
        e.preventDefault();
        viewerRef.current?.turnToPage(activeMeta?.pageCount ?? 1);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(1, Math.round((z - 0.25) * 100) / 100));
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        handleToggleZen();
      } else if (e.key === 'Escape') {
        if (zenMode) {
          exitZenMode();
        } else {
          setThumbsOpen(false);
          setOutlineOpen(false);
          setLibraryOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pdfDoc, exportOpen, activeMeta?.pageCount, zenMode, handleToggleZen, exitZenMode]);

  // Clean up PDFDocumentProxy on unmount
  useEffect(() => {
    return () => {
      if (pdfDocRef.current) {
        void pdfDocRef.current.destroy().catch(() => {});
        pdfDocRef.current = null;
      }
    };
  }, []);

  const isViewing = Boolean(pdfDoc && activeMeta);

  return (
    <div className={`fb-shell${zenMode && isViewing ? ' zen' : ''}`}>
      {!isViewing ? (
        <UploadScreen
          loading={loading}
          progress={progress}
          progressMessage={progressMessage}
          error={error}
          recentDocs={library}
          defaultExpiry={defaultExpiry}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onDefaultExpiryChange={setDefaultExpiry}
          onSelectFile={handleSelectFile}
          onOpenRecent={handleOpenSavedDoc}
          onOpenLibrary={() => {
            void refreshLibrary();
            setLibraryOpen(true);
          }}
          subtitle={uploadSubtitle}
        />
      ) : (
        <>
          <header className="fb-topbar">
            <div className="fb-topbar-group">
              <button
                type="button"
                className="fb-pill fb-pill-btn"
                onClick={() => void closeCurrentPdf()}
                title="Back to upload screen"
              >
                <ArrowLeft size={14} strokeWidth={1.75} />
                <span className="fb-hide-sm">Library</span>
              </button>
              <span className="fb-divider-v" />
              <div className="fb-pill-plain">
                <BookOpen size={14} strokeWidth={1.75} color="var(--fb-text-muted)" style={{ flexShrink: 0 }} />
                <span className="fb-doc-title" title={activeMeta!.fileName}>
                  {formatDisplayTitle(activeMeta!.title)}
                </span>
              </div>
            </div>
            <div className="fb-topbar-group">
              <button
                type="button"
                className="fb-pill fb-pill-btn"
                style={{ width: 30, padding: 0, justifyContent: 'center' }}
                onClick={handleToggleTheme}
                aria-label="Toggle theme"
                title="Toggle light or dark theme"
              >
                {theme === 'dark' ? (
                  <Sun size={14} strokeWidth={1.75} />
                ) : (
                  <Moon size={14} strokeWidth={1.75} />
                )}
              </button>
            </div>
          </header>

          <button
            type="button"
            className="fb-side-arrow prev"
            disabled={currentPage <= 1}
            onClick={() => viewerRef.current?.flipPrev()}
            aria-label="Previous page"
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            className="fb-side-arrow next"
            disabled={currentPage >= activeMeta!.pageCount}
            onClick={() => viewerRef.current?.flipNext()}
            aria-label="Next page"
          >
            <ChevronRight size={20} />
          </button>

          {zenMode && (
            <button
              type="button"
              className={`fb-zen-exit${zenExitVisible ? ' visible' : ''}`}
              onClick={exitZenMode}
              title="Exit fullscreen (Esc or F)"
              aria-label="Exit distraction-free mode"
            >
              <Minimize2 size={15} strokeWidth={1.75} />
            </button>
          )}

          <FlipbookViewer
            ref={viewerRef}
            doc={pdfDoc!}
            pageCount={activeMeta!.pageCount}
            aspectRatio={activeMeta!.aspectRatio}
            initialPage={currentPage}
            spreadMode={spreadMode}
            zoom={zoom}
            zenMode={zenMode}
            onPageChange={handlePageChange}
            onEffectiveDoubleChange={setEffectiveDouble}
            onTurnSound={handleTurnSound}
            onToggleZen={handleToggleZen}
          />

          <FloatingToolbar
            currentPage={currentPage}
            pageCount={activeMeta!.pageCount}
            zoom={zoom}
            isDoublePage={effectiveDouble}
            hasOutline={outline.length > 0}
            isBookmarked={activeMeta!.bookmarks.includes(currentPage)}
            soundEnabled={soundEnabled}
            isFullscreen={zenMode}
            onFirst={() => viewerRef.current?.turnToPage(1)}
            onPrev={() => viewerRef.current?.flipPrev()}
            onNext={() => viewerRef.current?.flipNext()}
            onLast={() => viewerRef.current?.turnToPage(activeMeta!.pageCount)}
            onJumpToPage={(p) => viewerRef.current?.turnToPage(p)}
            onZoomIn={() => setZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
            onZoomOut={() => setZoom((z) => Math.max(1, Math.round((z - 0.25) * 100) / 100))}
            onResetZoom={() => setZoom(1)}
            onToggleSpread={() => setSpreadMode(effectiveDouble ? 'single' : 'double')}
            onToggleThumbs={() => {
              setOutlineOpen(false);
              setLibraryOpen(false);
              setThumbsOpen((v) => !v);
            }}
            onToggleOutline={() => {
              setThumbsOpen(false);
              setLibraryOpen(false);
              setOutlineOpen((v) => !v);
            }}
            onToggleBookmark={() => void handleToggleBookmark()}
            onToggleSound={() => setSoundEnabled((v) => !v)}
            onToggleFullscreen={handleToggleZen}
            onOpenLibrary={() => {
              setThumbsOpen(false);
              setOutlineOpen(false);
              void refreshLibrary();
              setLibraryOpen(true);
            }}
            onOpenExport={() => setExportOpen(true)}
          />

          <ThumbnailDrawer
            open={thumbsOpen}
            doc={pdfDoc}
            pageCount={activeMeta!.pageCount}
            aspectRatio={activeMeta!.aspectRatio}
            currentPage={currentPage}
            bookmarks={activeMeta!.bookmarks}
            onClose={() => setThumbsOpen(false)}
            onJumpToPage={(p) => viewerRef.current?.turnToPage(p)}
          />

          <OutlineDrawer
            open={outlineOpen}
            outline={outline}
            onClose={() => setOutlineOpen(false)}
            onJumpToPage={(p) => viewerRef.current?.turnToPage(p)}
          />

          <ExportModal
            open={exportOpen}
            doc={pdfDoc}
            defaultTitle={activeMeta!.title}
            aspectRatio={activeMeta!.aspectRatio}
            pageCount={activeMeta!.pageCount}
            onClose={() => setExportOpen(false)}
            onSaveExport={onSaveExport}
            onNotify={showToast}
          />
        </>
      )}

      <LibraryDrawer
        open={libraryOpen}
        items={library}
        activeId={activeMeta?.id ?? null}
        storageStats={storageStats}
        onClose={() => setLibraryOpen(false)}
        onOpenDoc={(id) => void handleOpenSavedDoc(id)}
        onDeleteDoc={(id) => void handleDeleteDoc(id)}
        onChangeExpiry={(id, policy) => void handleChangeExpiry(id, policy)}
        onClearAll={() => void handleClearAll()}
      />

      {toast && (
        <div className="fb-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
};
