import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { PageFlip } from 'page-flip';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  getPageLayoutInfos,
  releaseCanvas,
  renderPageToCanvas,
  type PageLayoutInfo,
} from '../pdfEngine';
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

type BookSlot =
  | { kind: 'full'; pdfPage: number }
  | { kind: 'wide-left'; pdfPage: number; cropTop: number; cropBottom: number }
  | { kind: 'wide-right'; pdfPage: number; cropTop: number; cropBottom: number }
  | { kind: 'blank'; pdfPage: number };

function buildBookSlots(
  pageCount: number,
  infos: PageLayoutInfo[],
  isDouble: boolean
): BookSlot[] {
  const slots: BookSlot[] = [];

  if (!isDouble) {
    for (let p = 1; p <= pageCount; p++) {
      slots.push({ kind: 'full', pdfPage: p });
    }
    return slots;
  }

  for (let p = 1; p <= pageCount; p++) {
    const info = infos[p - 1];
    const wide = Boolean(info?.isWide);

    if (!wide) {
      slots.push({ kind: 'full', pdfPage: p });
    } else {
      // In StPageFlip with showCover:true:
      //   index 0 = front cover (right side solo)
      //   odd index (1, 3, 5...) = LEFT side of spread
      //   even index (2, 4, 6...) = RIGHT side of spread
      // Ensure wide pages always begin on a LEFT slot so they span [L | R] seamlessly.
      if (slots.length === 0) {
        slots.push({ kind: 'blank', pdfPage: p });
      } else if (slots.length % 2 === 0) {
        const prevPdf = slots[slots.length - 1].pdfPage;
        slots.push({ kind: 'blank', pdfPage: prevPdf });
      }
      slots.push({
        kind: 'wide-left',
        pdfPage: p,
        cropTop: info.cropTop,
        cropBottom: info.cropBottom,
      });
      slots.push({
        kind: 'wide-right',
        pdfPage: p,
        cropTop: info.cropTop,
        cropBottom: info.cropBottom,
      });
    }
  }

  return slots;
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
    const renderedDprRef = useRef<Map<number, number>>(new Map());
    const renderControllersRef = useRef<Map<number, AbortController>>(new Map());
    const currentPdfPageRef = useRef<number>(Math.max(1, Math.min(pageCount, initialPage)));
    const currentSlotRef = useRef<number>(0);

    const [activeSlot, setActiveSlot] = useState<number>(0);
    const [pageInfos, setPageInfos] = useState<PageLayoutInfo[]>([]);
    const [layout, setLayout] = useState<ComputedLayout>(() => ({
      pageWidth: 460,
      pageHeight: 620,
      isDouble: true,
    }));
    const [debouncedZoom, setDebouncedZoom] = useState(zoom);

    // Debounce zoom re-renders so rapid clicks stay instant
    useEffect(() => {
      const timer = window.setTimeout(() => {
        setDebouncedZoom(zoom);
      }, 140);
      return () => window.clearTimeout(timer);
    }, [zoom]);

    // Scan per-page layout info (native landscape + letterboxed wide spreads)
    useEffect(() => {
      let cancelled = false;
      setPageInfos([]);
      void getPageLayoutInfos(doc, aspectRatio).then((infos) => {
        if (!cancelled) {
          setPageInfos(infos);
        }
      });
      return () => {
        cancelled = true;
      };
    }, [doc, aspectRatio]);

    // Build smart virtual spread slots so wide double-page spreads span both halves cleanly
    const slots = useMemo(
      () => buildBookSlots(pageCount, pageInfos, layout.isDouble),
      [pageCount, pageInfos, layout.isDouble]
    );

    const pdfPageToSlot = useMemo(() => {
      const map = new Map<number, number>();
      slots.forEach((slot, idx) => {
        if (slot.kind !== 'blank' && !map.has(slot.pdfPage)) {
          map.set(slot.pdfPage, idx);
        }
      });
      return map;
    }, [slots]);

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

    // Windowed high-DPI lazy slot renderer (boosts visible spread resolution when zoomed in)
    const syncWindow = useCallback(
      (centerSlot: number, targetW: number, targetH: number, zoomLevel: number) => {
        const totalSlots = slots.length;
        if (totalSlots === 0) return;

        const renderMin = Math.max(0, centerSlot - 4);
        const renderMax = Math.min(totalSlots - 1, centerSlot + 5);
        const keepMin = Math.max(0, centerSlot - 6);
        const keepMax = Math.min(totalSlots - 1, centerSlot + 7);

        // Unload distant canvases to keep RAM low on 100+ page PDFs
        for (const [slotIdx, ctrl] of renderControllersRef.current.entries()) {
          if (slotIdx < keepMin || slotIdx > keepMax) {
            ctrl.abort();
            renderControllersRef.current.delete(slotIdx);
          }
        }
        for (const slotIdx of Array.from(renderedDprRef.current.keys())) {
          if (slotIdx < keepMin || slotIdx > keepMax) {
            releaseCanvas(canvasesRef.current.get(slotIdx));
            renderedDprRef.current.delete(slotIdx);
            placeholdersRef.current.get(slotIdx)?.classList.remove('hidden');
          }
        }

        const baseDpr = Math.max(1, window.devicePixelRatio || 1);

        // Prioritize active spread first, then buffer outward
        const order: number[] = [];
        for (let s = renderMin; s <= renderMax; s++) {
          order.push(s);
        }
        order.sort((a, b) => Math.abs(a - centerSlot) - Math.abs(b - centerSlot));

        for (const slotIdx of order) {
          const slot = slots[slotIdx];
          if (!slot || slot.kind === 'blank') continue;

          // Only apply high zoom multiplier to the currently visible spread
          const isActiveSpread = Math.abs(slotIdx - centerSlot) <= 1;
          const desiredZoom = isActiveSpread ? Math.max(1, zoomLevel) : 1;
          const targetDpr = Math.min(baseDpr * desiredZoom, 4.5);
          const alreadyDpr = renderedDprRef.current.get(slotIdx) ?? 0;

          if (alreadyDpr >= targetDpr - 0.15) continue;
          if (renderControllersRef.current.has(slotIdx)) {
            if (alreadyDpr > 0 && targetDpr > alreadyDpr + 0.25) {
              // Cancel lower-res render in favor of sharper zoomed render
              renderControllersRef.current.get(slotIdx)?.abort();
              renderControllersRef.current.delete(slotIdx);
            } else {
              continue;
            }
          }

          const canvas = canvasesRef.current.get(slotIdx);
          if (!canvas) continue;

          const ctrl = new AbortController();
          renderControllersRef.current.set(slotIdx, ctrl);

          const cropHalf =
            slot.kind === 'wide-left'
              ? 'left'
              : slot.kind === 'wide-right'
                ? 'right'
                : undefined;

          void renderPageToCanvas(doc, slot.pdfPage, canvas, {
            targetWidth: targetW,
            targetHeight: targetH,
            dpr: baseDpr,
            zoom: desiredZoom,
            cropHalf,
            cropTop: slot.kind === 'wide-left' || slot.kind === 'wide-right' ? slot.cropTop : 0,
            cropBottom: slot.kind === 'wide-left' || slot.kind === 'wide-right' ? slot.cropBottom : 1,
            signal: ctrl.signal,
          })
            .then((usedDpr) => {
              if (!ctrl.signal.aborted && usedDpr > 0) {
                renderedDprRef.current.set(slotIdx, usedDpr);
                placeholdersRef.current.get(slotIdx)?.classList.add('hidden');
              }
            })
            .catch(() => {
              // Ignore cancelled renders
            })
            .finally(() => {
              if (renderControllersRef.current.get(slotIdx) === ctrl) {
                renderControllersRef.current.delete(slotIdx);
              }
            });
        }
      },
      [doc, slots]
    );

    // Re-render visible spread at higher sharpness whenever zoom settles
    useEffect(() => {
      if (!pageFlipRef.current) return;
      syncWindow(currentSlotRef.current, layout.pageWidth, layout.pageHeight, debouncedZoom);
    }, [debouncedZoom, layout.pageWidth, layout.pageHeight, syncWindow]);

    // Mount / rebuild StPageFlip cleanly when document, layout geometry, or smart slots change
    useEffect(() => {
      const host = hostRef.current;
      if (!host || slots.length === 0) return;

      for (const ctrl of renderControllersRef.current.values()) {
        ctrl.abort();
      }
      renderControllersRef.current.clear();
      renderedDprRef.current.clear();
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
      for (let i = 0; i < slots.length; i++) {
        const slot = slots[i];
        const pageEl = document.createElement('div');
        pageEl.className = 'fb-page';
        if (slot.kind === 'blank') {
          pageEl.classList.add('blank');
        } else if (slot.kind === 'wide-left') {
          pageEl.classList.add('wide-left');
        } else if (slot.kind === 'wide-right') {
          pageEl.classList.add('wide-right');
        }
        pageEl.dataset.slotIndex = String(i);
        pageEl.dataset.pageNumber = String(slot.pdfPage);
        if (i === 0 || i === slots.length - 1) {
          pageEl.dataset.density = 'soft';
        }

        if (slot.kind !== 'blank') {
          const placeholder = document.createElement('div');
          placeholder.className = 'fb-page-placeholder';
          placeholder.textContent = `Page ${slot.pdfPage}`;

          const canvas = document.createElement('canvas');
          canvas.setAttribute('aria-label', `Page ${slot.pdfPage}`);

          pageEl.appendChild(canvas);
          pageEl.appendChild(placeholder);
          canvasesRef.current.set(i, canvas);
          placeholdersRef.current.set(i, placeholder);
        }

        container.appendChild(pageEl);
        pageElements.push(pageEl);
      }

      const startSlot = pdfPageToSlot.get(currentPdfPageRef.current) ?? 0;
      currentSlotRef.current = startSlot;
      setActiveSlot(startSlot);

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
        startPage: startSlot,
        drawShadow: true,
        maxShadowOpacity: 0.45,
        flippingTime: 560,
        autoSize: false,
        mobileScrollSupport: false,
        swipeDistance: 35,
        showPageCorners: true,
        useMouseEvents: true,
      });

      pageFlip.loadFromHTML(pageElements);
      pageFlip.on('flip', (event: { data: number }) => {
        const nextSlot = Math.max(0, Math.min(slots.length - 1, Number(event.data)));
        currentSlotRef.current = nextSlot;
        setActiveSlot(nextSlot);
        const nextPdfPage = slots[nextSlot]?.pdfPage ?? 1;
        currentPdfPageRef.current = nextPdfPage;
        onPageChange(nextPdfPage);
        onTurnSound?.();
        syncWindow(nextSlot, layout.pageWidth, layout.pageHeight, debouncedZoom);
      });

      pageFlipRef.current = pageFlip;
      syncWindow(startSlot, layout.pageWidth, layout.pageHeight, debouncedZoom);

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
        renderedDprRef.current.clear();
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
    }, [doc, slots, pdfPageToSlot, layout.pageWidth, layout.pageHeight, layout.isDouble, syncWindow, onPageChange, onTurnSound]);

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
          currentPdfPageRef.current = clamped;
          const targetSlot = pdfPageToSlot.get(clamped) ?? clamped - 1;
          currentSlotRef.current = targetSlot;
          setActiveSlot(targetSlot);
          const pf = pageFlipRef.current;
          if (!pf) return;
          try {
            pf.flip(targetSlot);
          } catch {
            pf.turnToPage(targetSlot);
          }
          onPageChange(clamped);
          syncWindow(targetSlot, layout.pageWidth, layout.pageHeight, debouncedZoom);
        },
      }),
      [pageCount, pdfPageToSlot, onPageChange, syncWindow, layout.pageWidth, layout.pageHeight, debouncedZoom]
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

    // Center solo pages (front cover, solo portrait page before a wide spread, or solo back cover)
    const centerOffsetX = useMemo(() => {
      if (!layout.isDouble || slots.length === 0) return 0;
      // Slot 0 = front cover (rendered on the right half)
      if (activeSlot === 0) {
        return -layout.pageWidth / 2;
      }
      // In StPageFlip with showCover:true, left slot index is always odd
      const leftIdx = activeSlot % 2 === 1 ? activeSlot : activeSlot - 1;
      const rightIdx = leftIdx + 1;
      const leftSlot = slots[leftIdx];
      const rightSlot = slots[rightIdx];

      const leftEmpty = !leftSlot || leftSlot.kind === 'blank';
      const rightEmpty = !rightSlot || rightSlot.kind === 'blank';

      if (!leftEmpty && rightEmpty) {
        return layout.pageWidth / 2;
      }
      if (leftEmpty && !rightEmpty) {
        return -layout.pageWidth / 2;
      }
      return 0;
    }, [layout.isDouble, layout.pageWidth, slots, activeSlot]);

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
          <div
            ref={hostRef}
            className="fb-book-host"
            style={{
              transform: centerOffsetX !== 0 ? `translateX(${centerOffsetX}px)` : undefined,
            }}
          />
        </div>
      </div>
    );
  }
);

FlipbookViewer.displayName = 'FlipbookViewer';
