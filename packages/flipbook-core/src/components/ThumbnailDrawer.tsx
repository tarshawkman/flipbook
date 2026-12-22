import React, { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { Bookmark, Grid2X2, X } from 'lucide-react';
import { releaseCanvas, renderPageToCanvas } from '../pdfEngine';

interface ThumbTileProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  aspectRatio: number;
  active: boolean;
  bookmarked: boolean;
  onSelect: (pageNumber: number) => void;
}

const ThumbTile: React.FC<ThumbTileProps> = ({
  doc,
  pageNumber,
  aspectRatio,
  active,
  bookmarked,
  onSelect,
}) => {
  const tileRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = tileRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
        }
      },
      { rootMargin: '220px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !canvasRef.current) return;
    const controller = new AbortController();
    const canvas = canvasRef.current;
    const targetW = 140;
    const targetH = Math.max(80, Math.round(targetW / aspectRatio));
    void renderPageToCanvas(doc, pageNumber, canvas, {
      targetWidth: targetW,
      targetHeight: targetH,
      dpr: Math.min(window.devicePixelRatio || 1, 1.5),
      signal: controller.signal,
    }).catch(() => {});

    return () => {
      controller.abort();
      releaseCanvas(canvas);
    };
  }, [doc, pageNumber, aspectRatio, visible]);

  return (
    <button
      ref={tileRef}
      type="button"
      className={`fb-thumb-card${active ? ' active' : ''}`}
      onClick={() => onSelect(pageNumber)}
    >
      <div className="fb-thumb-frame" style={{ aspectRatio: String(aspectRatio) }}>
        <canvas ref={canvasRef} />
      </div>
      {bookmarked && <Bookmark size={12} fill="currentColor" className="fb-thumb-bookmark" />}
      <span>{pageNumber}</span>
    </button>
  );
};

interface ThumbnailDrawerProps {
  open: boolean;
  doc: PDFDocumentProxy | null;
  pageCount: number;
  aspectRatio: number;
  currentPage: number;
  bookmarks: number[];
  onClose: () => void;
  onJumpToPage: (pageNumber: number) => void;
}

export const ThumbnailDrawer: React.FC<ThumbnailDrawerProps> = ({
  open,
  doc,
  pageCount,
  aspectRatio,
  currentPage,
  bookmarks,
  onClose,
  onJumpToPage,
}) => {
  if (!open || !doc) return null;

  return (
    <>
      <div className="fb-backdrop" onClick={onClose} />
      <aside className="fb-drawer left" aria-label="Page thumbnails">
        <div className="fb-drawer-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <Grid2X2 size={14} strokeWidth={1.75} color="var(--fb-text-muted)" />
            Pages <span className="fb-count-mono">{pageCount}</span>
          </span>
          <button type="button" className="fb-btn" onClick={onClose} aria-label="Close thumbnails">
            <X size={16} />
          </button>
        </div>
        <div className="fb-drawer-body">
          <div className="fb-thumbs-grid">
            {Array.from({ length: pageCount }, (_, i) => i + 1).map((pageNum) => (
              <ThumbTile
                key={pageNum}
                doc={doc}
                pageNumber={pageNum}
                aspectRatio={aspectRatio}
                active={pageNum === currentPage}
                bookmarked={bookmarks.includes(pageNum)}
                onSelect={(p) => {
                  onJumpToPage(p);
                  onClose();
                }}
              />
            ))}
          </div>
        </div>
      </aside>
    </>
  );
};
