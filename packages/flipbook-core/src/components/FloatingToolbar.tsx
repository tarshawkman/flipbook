import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  File as FileIcon,
  Grid2X2,
  HardDrive,
  ListTree,
  Maximize2,
  Minimize2,
  RotateCcw,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

interface FloatingToolbarProps {
  currentPage: number;
  pageCount: number;
  zoom: number;
  isDoublePage: boolean;
  hasOutline: boolean;
  isBookmarked: boolean;
  soundEnabled: boolean;
  isFullscreen: boolean;
  onFirst: () => void;
  onPrev: () => void;
  onNext: () => void;
  onLast: () => void;
  onJumpToPage: (page: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onToggleSpread: () => void;
  onToggleThumbs: () => void;
  onToggleOutline: () => void;
  onToggleBookmark: () => void;
  onToggleSound: () => void;
  onToggleFullscreen: () => void;
  onOpenLibrary: () => void;
  onOpenExport: () => void;
}

export const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
  currentPage,
  pageCount,
  zoom,
  isDoublePage,
  hasOutline,
  isBookmarked,
  soundEnabled,
  isFullscreen,
  onFirst,
  onPrev,
  onNext,
  onLast,
  onJumpToPage,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onToggleSpread,
  onToggleThumbs,
  onToggleOutline,
  onToggleBookmark,
  onToggleSound,
  onToggleFullscreen,
  onOpenLibrary,
  onOpenExport,
}) => {
  const [jumpValue, setJumpValue] = useState(String(currentPage));

  useEffect(() => {
    setJumpValue(String(currentPage));
  }, [currentPage]);

  const commitJump = () => {
    const parsed = parseInt(jumpValue, 10);
    if (!Number.isNaN(parsed)) {
      const clamped = Math.max(1, Math.min(pageCount, parsed));
      onJumpToPage(clamped);
      setJumpValue(String(clamped));
    } else {
      setJumpValue(String(currentPage));
    }
  };

  return (
    <div className="fb-toolbar-wrap">
      <div className="fb-toolbar" role="toolbar" aria-label="Flipbook controls">
        <button
          type="button"
          className="fb-btn"
          disabled={currentPage <= 1}
          onClick={onFirst}
          title="First page (Home)"
          aria-label="First page"
        >
          <ChevronsLeft size={16} />
        </button>
        <button
          type="button"
          className="fb-btn"
          disabled={currentPage <= 1}
          onClick={onPrev}
          title="Previous page (Left arrow)"
          aria-label="Previous page"
        >
          <ChevronLeft size={16} />
        </button>

        <div className="fb-page-jump">
          <input
            type="number"
            min={1}
            max={pageCount}
            className="fb-page-input"
            aria-label="Jump to page"
            value={jumpValue}
            onChange={(e) => setJumpValue(e.target.value)}
            onBlur={commitJump}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitJump();
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
          <span>/ {pageCount}</span>
        </div>

        <button
          type="button"
          className="fb-btn"
          disabled={currentPage >= pageCount}
          onClick={onNext}
          title="Next page (Right arrow)"
          aria-label="Next page"
        >
          <ChevronRight size={16} />
        </button>
        <button
          type="button"
          className="fb-btn"
          disabled={currentPage >= pageCount}
          onClick={onLast}
          title="Last page (End)"
          aria-label="Last page"
        >
          <ChevronsRight size={16} />
        </button>

        <div className="fb-sep" />

        <button
          type="button"
          className="fb-btn"
          disabled={zoom <= 1}
          onClick={onZoomOut}
          title="Zoom out (-)"
          aria-label="Zoom out"
        >
          <ZoomOut size={15} />
        </button>
        <span className="fb-zoom-label">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          className="fb-btn"
          disabled={zoom >= 3}
          onClick={onZoomIn}
          title="Zoom in (+)"
          aria-label="Zoom in"
        >
          <ZoomIn size={15} />
        </button>
        {zoom > 1.01 && (
          <button
            type="button"
            className="fb-btn"
            onClick={onResetZoom}
            title="Reset zoom (0)"
            aria-label="Reset zoom"
          >
            <RotateCcw size={14} />
          </button>
        )}

        <div className="fb-sep" />

        <button
          type="button"
          className={`fb-btn${isDoublePage ? ' active' : ''}`}
          onClick={onToggleSpread}
          title={isDoublePage ? 'Switch to single-page view' : 'Switch to double-page spread'}
          aria-label="Toggle single or double page"
        >
          {isDoublePage ? <BookOpen size={15} /> : <FileIcon size={15} />}
        </button>
        <button
          type="button"
          className="fb-btn"
          onClick={onToggleThumbs}
          title="Thumbnails"
          aria-label="Open thumbnails"
        >
          <Grid2X2 size={15} />
        </button>
        <button
          type="button"
          className={`fb-btn${hasOutline ? '' : ''}`}
          onClick={onToggleOutline}
          title="Table of Contents"
          aria-label="Open table of contents"
        >
          <ListTree size={15} />
        </button>
        <button
          type="button"
          className={`fb-btn${isBookmarked ? ' active' : ''}`}
          onClick={onToggleBookmark}
          title={isBookmarked ? 'Remove bookmark' : 'Bookmark current page'}
          aria-label={isBookmarked ? 'Remove bookmark' : 'Bookmark page'}
        >
          <Bookmark size={15} fill={isBookmarked ? 'currentColor' : 'none'} />
        </button>

        <div className="fb-sep" />

        <button
          type="button"
          className={`fb-btn${soundEnabled ? ' active' : ''}`}
          onClick={onToggleSound}
          title={soundEnabled ? 'Mute page-turn sound' : 'Enable page-turn sound'}
          aria-label="Toggle page-turn sound"
        >
          {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
        </button>
        <button
          type="button"
          className="fb-btn"
          onClick={onToggleFullscreen}
          title="Zen fullscreen (F or double-click)"
          aria-label="Toggle distraction-free fullscreen"
        >
          {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
        <button
          type="button"
          className="fb-btn"
          onClick={onOpenLibrary}
          title="Local Library"
          aria-label="Open library"
        >
          <HardDrive size={15} />
        </button>

        <div className="fb-sep" />

        <button
          type="button"
          className="fb-btn primary"
          onClick={onOpenExport}
          title="Export as standalone HTML5 flipbook"
        >
          <Download size={14} />
          <span className="fb-hide-sm">Export</span>
        </button>
      </div>
    </div>
  );
};
