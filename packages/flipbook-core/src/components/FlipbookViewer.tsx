import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { PageFlip } from 'page-flip';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { releaseCanvas, renderPageToCanvas } from '../pdfEngine';
import type { SpreadMode } from '../types';

export interface FlipbookViewerHandle {
  flipNext: () => void;
  flipPrev: () => void;
  turnToPage: (pageNumber: number) => void;
}

interface FlipbookViewerProps {
  doc: PDFDocumentProxy;
  pageCount: number;
  aspectRatio: number;
  initialPage: number;
  spreadMode: SpreadMode;
  zoom: number;
  zenMode?: boolean;
  onPageChange: (pageNumber: number) => void;
  onEffectiveDoubleChange: (isDouble: boolean) => void;
  onTurnSound?: () => void;
  onToggleZen?: () => void;
}

interface ComputedLayout {
  pageWidth: number;
  pageHeight: number;
  isDouble: boolean;
}

function computeLayout(
  containerW: number,
  containerH: number,
  aspectRatio: number,
  spreadMode: SpreadMode,
  pageCount: number
): ComputedLayout {
  const safeAspect = Number.isFinite(aspectRatio) && aspectRatio > 0.15 ? aspectRatio : 0.707;
  const isDouble =
    spreadMode === 'double'
      ? pageCount > 1
      : spreadMode === 'single'
        ? false
        : containerW >= 780 && pageCount > 1;

  const availW = Math.max(220, containerW);
  const availH = Math.max(240, containerH);

  const maxPageW = isDouble ? availW / 2 : availW;
  let pageH = availH;
  let pageW = pageH * safeAspect;
  if (pageW > maxPageW) {
    pageW = maxPageW;
    pageH = pageW / safeAspect;
  }

  return {
    pageWidth: Math.max(160, Math.floor(pageW)),
    pageHeight: Math.max(200, Math.floor(pageH)),
    isDouble,
  };
}

export const FlipbookViewer = forwardRef<FlipbookViewerHandle, FlipbookViewerProps>(
  (
    {
      doc,
      pageCount,
      aspectRatio,
      initialPage,
      spreadMode,
      zoom,
      zenMode = false,
      onPageChange,
      onEffectiveDoubleChange,
      onTurnSound,
      onToggleZen,
    },
    ref
  ) => {
    const stageRef = useRef<HTMLDivElement | null>(null);
    const hostRef = useRef<HTMLDivElement | null>(null);
    const pageFlipRef = useRef<PageFlip | null>(null);
    const canvasesRef = useRef<Map<number, HTMLCanvasElement>>(new Map());
    const placeholdersRef = useRef<Map<number, HTMLDivElement>>(new Map());
    const renderedRef = useRef<Set<number>>(new Set());
    const renderControllersRef = useRef<Map<number, AbortController>>(new Map());
    const currentPageRef = useRef<number>(Math.max(1, Math.min(pageCount, initialPage)));

    const [layout, setLayout] = useState<ComputedLayout>(() => ({
      pageWidth: 460,
      pageHeight: 620,
      isDouble: true,
    }));

    // Pan state when zoomed in
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const [panning, setPanning] = useState(false);
    const panOriginRef = useRef({ x: 0, y: 0, startX: 0, startY: 0 });

    useEffect(() => {
      if (zoom <= 1.01) {
        setPan({ x: 0, y: 0 });
      }
    }, [zoom]);

    // Observe stage inner box (without double-counting CSS padding)
    useEffect(() => {
      const stage = stageRef.current;
      if (!stage) return;

      const updateSize = () => {
        const rect = stage.getBoundingClientRect();
        const computed = window.getComputedStyle(stage);
        const padL = parseFloat(computed.paddingLeft) || 0;
        const padR = parseFloat(computed.paddingRight) || 0;
        const padT = parseFloat(computed.paddingTop) || 0;
        const padB = parseFloat(computed.paddingBottom) || 0;
        const innerW = Math.max(220, rect.width - padL - padR);
        const innerH = Math.max(240, rect.height - padT - padB);
        const next = computeLayout(
          innerW,
          innerH,
          aspectRatio,
          spreadMode,
          pageCount
        );
        setLayout((prev) =>
          Math.abs(prev.pageWidth - next.pageWidth) > 3 ||
          Math.abs(prev.pageHeight - next.pageHeight) > 3 ||
          prev.isDouble !== next.isDouble
            ? next
            : prev
        );
      };

      updateSize();
      const rafId = requestAnimationFrame(updateSize);
      const ro = new ResizeObserver(updateSize);
      ro.observe(stage);
      window.addEventListener('resize', updateSize);
      return () => {
        cancelAnimationFrame(rafId);
        ro.disconnect();
        window.removeEventListener('resize', updateSize);
      };
    }, [aspectRatio, spreadMode, pageCount, zenMode]);

    useEffect(() => {
      onEffectiveDoubleChange(layout.isDouble);
    }, [layout.isDouble, onEffectiveDoubleChange]);

    // Windowed high-DPI lazy page renderer
    const syncWindow = useCallback(
      (centerPage: number, targetW: number, targetH: number) => {
        const renderMin = Math.max(1, centerPage - 3);
        const renderMax = Math.min(pageCount, centerPage + 4);
        const keepMin = Math.max(1, centerPage - 5);
        const keepMax = Math.min(pageCount, centerPage + 6);

        // Unload distant canvases to keep RAM low on 100+ page PDFs
        for (const [pageNum, ctrl] of renderControllersRef.current.entries()) {
          if (pageNum < keepMin || pageNum > keepMax) {
            ctrl.abort();
            renderControllersRef.current.delete(pageNum);
          }
        }
        for (const pageNum of Array.from(renderedRef.current)) {
          if (pageNum < keepMin || pageNum > keepMax) {
            releaseCanvas(canvasesRef.current.get(pageNum));
            renderedRef.current.delete(pageNum);
            placeholdersRef.current.get(pageNum)?.classList.remove('hidden');
          }
        }

        // Prioritize center pages first, then buffer outward
        const order: number[] = [];
        for (let p = renderMin; p <= renderMax; p++) {
          order.push(p);
        }
        order.sort((a, b) => Math.abs(a - centerPage) - Math.abs(b - centerPage));

        for (const pageNum of order) {
          if (renderedRef.current.has(pageNum) || renderControllersRef.current.has(pageNum)) {
            continue;
          }
          const canvas = canvasesRef.current.get(pageNum);
          if (!canvas) continue;

          const ctrl = new AbortController();
          renderControllersRef.current.set(pageNum, ctrl);

          void renderPageToCanvas(doc, pageNum, canvas, {
            targetWidth: targetW,
            targetHeight: targetH,
            dpr: window.devicePixelRatio || 1,
            signal: ctrl.signal,
          })
            .then(() => {
              if (!ctrl.signal.aborted) {
                renderedRef.current.add(pageNum);
                placeholdersRef.current.get(pageNum)?.classList.add('hidden');
              }
            })
            .catch(() => {
              // Ignore cancelled renders
            })
            .finally(() => {
              if (renderControllersRef.current.get(pageNum) === ctrl) {
                renderControllersRef.current.delete(pageNum);
              }
            });
        }
      },
      [doc, pageCount]
    );

    // Mount / rebuild StPageFlip cleanly when document or layout geometry changes
    useEffect(() => {
      const host = hostRef.current;
      if (!host) return;

      // Clean up any previous instance
      for (const ctrl of renderControllersRef.current.values()) {
        ctrl.abort();
      }
      renderControllersRef.current.clear();
      renderedRef.current.clear();
      canvasesRef.current.clear();
      placeholdersRef.current.clear();

      if (pageFlipRef.current) {
        try {
          pageFlipRef.current.destroy();
        } catch {
          // Ignore destroy edge cases
        }
        pageFlipRef.current = null;
      }
      host.innerHTML = '';

      const container = document.createElement('div');
      container.className = 'fb-flipbook-root';
      host.appendChild(container);

      const pageElements: HTMLElement[] = [];
      for (let i = 1; i <= pageCount; i++) {
        const pageEl = document.createElement('div');
        pageEl.className = 'fb-page';
        pageEl.dataset.pageNumber = String(i);
        if (i === 1 || i === pageCount) {
          pageEl.dataset.density = 'soft';
        }

        const placeholder = document.createElement('div');
        placeholder.className = 'fb-page-placeholder';
        placeholder.textContent = `Page ${i}`;

        const canvas = document.createElement('canvas');
        canvas.setAttribute('aria-label', `Page ${i}`);

        pageEl.appendChild(canvas);
        pageEl.appendChild(placeholder);
        container.appendChild(pageEl);

        pageElements.push(pageEl);
        canvasesRef.current.set(i, canvas);
        placeholdersRef.current.set(i, placeholder);
      }

      const startIndex = Math.max(0, Math.min(pageCount - 1, currentPageRef.current - 1));

      const pageFlip = new PageFlip(container, {
        width: layout.pageWidth,
        height: layout.pageHeight,
        size: 'fixed',
        minWidth: 160,
        maxWidth: 1800,
        minHeight: 200,
        maxHeight: 2400,
        showCover: true,
        usePortrait: !layout.isDouble,
        startPage: startIndex,
        drawShadow: true,
        maxShadowOpacity: 0.48,
        flippingTime: 560,
        autoSize: false,
        mobileScrollSupport: false,
        swipeDistance: 35,
        showPageCorners: true,
        useMouseEvents: true,
      });

      pageFlip.loadFromHTML(pageElements);
      pageFlip.on('flip', (event: { data: number }) => {
        const nextPage = Math.max(1, Math.min(pageCount, Number(event.data) + 1));
        currentPageRef.current = nextPage;
        onPageChange(nextPage);
        onTurnSound?.();
        syncWindow(nextPage, layout.pageWidth, layout.pageHeight);
      });

      pageFlipRef.current = pageFlip;
      syncWindow(currentPageRef.current, layout.pageWidth, layout.pageHeight);

      return () => {
        for (const ctrl of renderControllersRef.current.values()) {
          ctrl.abort();
        }
        renderControllersRef.current.clear();
        for (const canvas of canvasesRef.current.values()) {
          releaseCanvas(canvas);
        }
        canvasesRef.current.clear();
        placeholdersRef.current.clear();
        renderedRef.current.clear();
        try {
          pageFlip.destroy();
        } catch {
          // Ignore teardown errors
        }
        if (pageFlipRef.current === pageFlip) {
          pageFlipRef.current = null;
        }
        host.innerHTML = '';
      };
    }, [doc, pageCount, layout.pageWidth, layout.pageHeight, layout.isDouble, syncWindow, onPageChange, onTurnSound]);

    useImperativeHandle(
      ref,
      () => ({
        flipNext: () => {
          pageFlipRef.current?.flipNext();
        },
        flipPrev: () => {
          pageFlipRef.current?.flipPrev();
        },
        turnToPage: (pageNumber: number) => {
          const clamped = Math.max(1, Math.min(pageCount, pageNumber));
          currentPageRef.current = clamped;
          const pf = pageFlipRef.current;
          if (!pf) return;
          const index = clamped - 1;
          try {
            pf.flip(index);
          } catch {
            pf.turnToPage(index);
          }
          onPageChange(clamped);
          syncWindow(clamped, layout.pageWidth, layout.pageHeight);
        },
      }),
      [pageCount, onPageChange, syncWindow, layout.pageWidth, layout.pageHeight]
    );

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (zoom <= 1.01) return;
      setPanning(true);
      panOriginRef.current = {
        x: pan.x,
        y: pan.y,
        startX: e.clientX,
        startY: e.clientY,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!panning) return;
      setPan({
        x: panOriginRef.current.x + (e.clientX - panOriginRef.current.startX),
        y: panOriginRef.current.y + (e.clientY - panOriginRef.current.startY),
      });
    };

    const lastWheelFlipRef = useRef(0);

    const stopPanning = () => {
      if (panning) setPanning(false);
    };

    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
      if (!zenMode || zoom > 1.02) return;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (Math.abs(delta) < 12) return;
      const now = Date.now();
      if (now - lastWheelFlipRef.current < 340) return;
      lastWheelFlipRef.current = now;
      if (delta > 0) {
        pageFlipRef.current?.flipNext();
      } else {
        pageFlipRef.current?.flipPrev();
      }
    };

    const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
      if (!onToggleZen || zoom > 1.02) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, input, select, a')) return;
      onToggleZen();
    };

    return (
      <div
        ref={stageRef}
        className={`fb-stage${zoom > 1.01 ? ' pannable' : ''}${panning ? ' panning' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={stopPanning}
        onPointerCancel={stopPanning}
        onWheel={handleWheel}
        onDoubleClick={handleDoubleClick}
      >
        <div
          className={`fb-zoom-layer${zoom > 1.01 ? ' zoomed' : ''}`}
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          <div ref={hostRef} className="fb-book-host" />
        </div>
      </div>
    );
  }
);

FlipbookViewer.displayName = 'FlipbookViewer';
