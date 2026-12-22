import {
  getDocument,
  GlobalWorkerOptions,
  type PDFDocumentProxy,
  type RenderTask,
} from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { OutlineItem } from './types';

// Locally bundled worker — zero remote CDN requests, fully CSP-compliant.
GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

export interface PdfMetadataInfo {
  pageCount: number;
  width: number;
  height: number;
  aspectRatio: number;
  title: string;
  outline: OutlineItem[];
}

export class PdfValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PdfValidationError';
  }
}

/**
 * Validates that the given bytes contain a PDF header within the first 1024 bytes.
 */
export function hasPdfMagicHeader(bytes: ArrayBuffer): boolean {
  if (bytes.byteLength < 5) return false;
  const headerSlice = new Uint8Array(bytes, 0, Math.min(1024, bytes.byteLength));
  const needle = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"
  for (let i = 0; i <= headerSlice.length - needle.length; i++) {
    let match = true;
    for (let j = 0; j < needle.length; j++) {
      if (headerSlice[i + j] !== needle[j]) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

export async function loadPdfDocument(
  bytes: ArrayBuffer,
  onProgress?: (fraction: number, message: string) => void
): Promise<PDFDocumentProxy> {
  if (!bytes || bytes.byteLength === 0) {
    throw new PdfValidationError('The selected file is empty.');
  }
  if (!hasPdfMagicHeader(bytes)) {
    throw new PdfValidationError(
      'This file does not appear to be a valid PDF document (missing %PDF- header).'
    );
  }

  onProgress?.(0.08, 'Parsing PDF structure…');

  // Clone buffer so PDF.js worker transfer never detaches caller's ArrayBuffer.
  const copy = new Uint8Array(bytes.slice(0));
  const loadingTask = getDocument({
    data: copy,
    useSystemFonts: true,
    isEvalSupported: false,
  });

  loadingTask.onProgress = ({ loaded, total }: { loaded: number; total: number }) => {
    if (total > 0) {
      onProgress?.(0.1 + 0.55 * Math.min(1, loaded / total), 'Loading PDF pages…');
    }
  };

  try {
    const doc = await loadingTask.promise;
    if (doc.numPages < 1) {
      await doc.destroy();
      throw new PdfValidationError('This PDF contains no pages.');
    }
    onProgress?.(0.75, 'Reading document metadata…');
    return doc;
  } catch (err) {
    if (err instanceof PdfValidationError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    if (message.toLowerCase().includes('password')) {
      throw new PdfValidationError('Password-protected PDFs are not supported yet.');
    }
    throw new PdfValidationError(`Could not open PDF: ${message}`);
  }
}

interface RawOutlineNode {
  title: string;
  dest: string | unknown[] | null;
  items?: RawOutlineNode[];
}

async function resolveDestPage(
  doc: PDFDocumentProxy,
  dest: string | unknown[] | null
): Promise<number | null> {
  if (!dest) return null;
  try {
    let explicitDest: unknown[] | null = null;
    if (typeof dest === 'string') {
      explicitDest = (await doc.getDestination(dest)) as unknown[] | null;
    } else if (Array.isArray(dest)) {
      explicitDest = dest;
    }
    if (!explicitDest || explicitDest.length === 0) return null;
    const ref = explicitDest[0];
    if (typeof ref === 'number') {
      return ref + 1;
    }
    if (ref && typeof ref === 'object') {
      const pageIndex = await doc.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
      return pageIndex + 1;
    }
    return null;
  } catch {
    return null;
  }
}

async function mapOutlineNodes(
  doc: PDFDocumentProxy,
  nodes: RawOutlineNode[],
  prefix = 'toc'
): Promise<OutlineItem[]> {
  const result: OutlineItem[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    const id = `${prefix}-${i}`;
    const pageNumber = await resolveDestPage(doc, node.dest);
    const children =
      node.items && node.items.length > 0
        ? await mapOutlineNodes(doc, node.items, id)
        : [];
    result.push({
      id,
      title: node.title?.trim() || `Section ${i + 1}`,
      pageNumber,
      children,
    });
  }
  return result;
}

export async function extractPdfMetadata(
  doc: PDFDocumentProxy,
  fallbackTitle: string
): Promise<PdfMetadataInfo> {
  const firstPage = await doc.getPage(1);
  const viewport = firstPage.getViewport({ scale: 1 });
  const width = Math.max(1, viewport.width);
  const height = Math.max(1, viewport.height);
  const aspectRatio = width / height;

  let title = fallbackTitle;
  try {
    const meta = await doc.getMetadata();
    const info = meta?.info as { Title?: string } | undefined;
    if (info?.Title && info.Title.trim().length > 0) {
      title = info.Title.trim();
    }
  } catch {
    // Keep fallback title
  }

  let outline: OutlineItem[] = [];
  try {
    const rawOutline = (await doc.getOutline()) as RawOutlineNode[] | null;
    if (rawOutline && rawOutline.length > 0) {
      outline = await mapOutlineNodes(doc, rawOutline);
    }
  } catch {
    outline = [];
  }

  return {
    pageCount: doc.numPages,
    width,
    height,
    aspectRatio,
    title,
    outline,
  };
}

export function cleanFileTitle(fileName: string): string {
  return fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim() || 'Untitled Flipbook';
}

export interface PageLayoutInfo {
  aspectRatio: number;
  isWide: boolean;
  /** Normalized vertical bounds [0..1] of non-blank content (strips baked-in white letterbox bars). */
  cropTop: number;
  cropBottom: number;
}

export interface RenderPageOptions {
  targetWidth: number;
  targetHeight: number;
  dpr?: number;
  zoom?: number;
  cropHalf?: 'left' | 'right';
  cropTop?: number;
  cropBottom?: number;
  background?: string;
  signal?: AbortSignal;
}

const MAX_CANVAS_EDGE = 4096;

/**
 * Inspects a tiny offscreen render to detect baked-in white top/bottom letterbox bars
 * (common in comic PDFs where a wide double-page spread is placed inside a portrait page).
 */
async function detectLetterboxedWideContent(
  doc: PDFDocumentProxy,
  pageNumber: number,
  pageRatio: number
): Promise<{ isWide: boolean; cropTop: number; cropBottom: number }> {
  const page = await doc.getPage(pageNumber);
  const vp1 = page.getViewport({ scale: 1 });
  const sampleW = 96;
  const scale = sampleW / Math.max(1, vp1.width);
  const vp = page.getViewport({ scale });
  const w = Math.max(1, Math.floor(vp.width));
  const h = Math.max(1, Math.floor(vp.height));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return { isWide: pageRatio > 1.15, cropTop: 0, cropBottom: 1 };
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;

  const { data } = ctx.getImageData(0, 0, w, h);
  releaseCanvas(canvas);

  const isRowBlank = (y: number): boolean => {
    let nonWhite = 0;
    const rowOffset = y * w * 4;
    for (let x = 0; x < w; x++) {
      const idx = rowOffset + x * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      if (r < 242 || g < 242 || b < 242) {
        nonWhite++;
      }
    }
    // Allow tiny scan speckle (< 2% of row width)
    return nonWhite / w < 0.02;
  };

  let top = 0;
  while (top < h && isRowBlank(top)) top++;

  let bottom = h - 1;
  while (bottom > top && isRowBlank(bottom)) bottom--;

  if (bottom <= top) {
    return { isWide: pageRatio > 1.15, cropTop: 0, cropBottom: 1 };
  }

  const topFrac = top / h;
  const bottomBlankFrac = (h - 1 - bottom) / h;
  const contentHeightFrac = (bottom - top + 1) / h;
  const contentRatio = pageRatio / Math.max(0.1, contentHeightFrac);

  // Trigger only when clearly letterboxed top & bottom AND resulting artwork is landscape
  if (topFrac >= 0.12 && bottomBlankFrac >= 0.12 && contentRatio > 1.15) {
    const pad = 0.01;
    return {
      isWide: true,
      cropTop: Math.max(0, topFrac - pad),
      cropBottom: Math.min(1, (bottom + 1) / h + pad),
    };
  }

  return { isWide: pageRatio > 1.15, cropTop: 0, cropBottom: 1 };
}

/**
 * Reads every page's aspect ratio and detects both native landscape spreads
 * and letterboxed wide spreads embedded inside portrait PDF pages.
 */
export async function getPageLayoutInfos(
  doc: PDFDocumentProxy,
  baseAspectRatio: number
): Promise<PageLayoutInfo[]> {
  const infos: PageLayoutInfo[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    try {
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      const ratio = vp.height > 0 ? vp.width / vp.height : 0.707;

      if (ratio > 1.15 || ratio > baseAspectRatio * 1.35) {
        infos.push({ aspectRatio: ratio, isWide: true, cropTop: 0, cropBottom: 1 });
      } else {
        const detected = await detectLetterboxedWideContent(doc, i, ratio);
        infos.push({
          aspectRatio: ratio,
          isWide: detected.isWide,
          cropTop: detected.cropTop,
          cropBottom: detected.cropBottom,
        });
      }
    } catch {
      infos.push({ aspectRatio: 0.707, isWide: false, cropTop: 0, cropBottom: 1 });
    }
  }
  return infos;
}

/**
 * Renders a PDF page (or one seamless half of a wide spread) onto a canvas
 * at full DPR × zoom resolution (capped cleanly to stay within browser limits).
 */
export async function renderPageToCanvas(
  doc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  options: RenderPageOptions
): Promise<number> {
  const {
    targetWidth,
    targetHeight,
    dpr = window.devicePixelRatio || 1,
    zoom = 1,
    cropHalf,
    cropTop = 0,
    cropBottom = 1,
    background = '#ffffff',
    signal,
  } = options;
  if (signal?.aborted) return 0;

  const page = await doc.getPage(pageNumber);
  if (signal?.aborted) return 0;

  const baseViewport = page.getViewport({ scale: 1 });
  const baseW = Math.max(1, baseViewport.width);
  const baseH = Math.max(1, baseViewport.height);
  const safeTop = Math.max(0, Math.min(0.45, cropTop));
  const safeBottom = Math.max(safeTop + 0.1, Math.min(1, cropBottom));
  const contentH = baseH * (safeBottom - safeTop);

  // Boost resolution smoothly when zoomed in so text & artwork stay crisp
  const desiredScale = Math.min(Math.max(dpr, 1) * Math.max(1, zoom), 4.5);
  const maxAllowedByEdge = Math.min(
    MAX_CANVAS_EDGE / Math.max(1, targetWidth),
    MAX_CANVAS_EDGE / Math.max(1, targetHeight)
  );
  const effectiveDpr = Math.max(1, Math.min(desiredScale, maxAllowedByEdge));

  const slotW = Math.max(1, Math.floor(targetWidth * effectiveDpr));
  const slotH = Math.max(1, Math.floor(targetHeight * effectiveDpr));

  const fitScale = cropHalf
    ? Math.min((slotW * 2) / baseW, slotH / contentH)
    : Math.min(slotW / baseW, slotH / baseH);

  const viewport = page.getViewport({ scale: Math.max(0.2, fitScale) });

  // Render onto an offscreen canvas first when updating an already-drawn canvas to avoid flicker
  const isSwap = canvas.width > 0 && canvas.height > 0;
  const targetCanvas = isSwap ? document.createElement('canvas') : canvas;
  const outW = cropHalf ? slotW : Math.max(1, Math.floor(viewport.width));
  const outH = cropHalf ? slotH : Math.max(1, Math.floor(viewport.height));

  if (targetCanvas.width !== outW || targetCanvas.height !== outH) {
    targetCanvas.width = outW;
    targetCanvas.height = outH;
  }

  const ctx = targetCanvas.getContext('2d', { alpha: false });
  if (!ctx) return 0;

  ctx.save();
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, outW, outH);
  ctx.restore();

  const renderParams: Parameters<typeof page.render>[0] = {
    canvasContext: ctx,
    viewport,
  };

  if (cropHalf) {
    const scaledContentH = contentH * fitScale;
    const fullOffsetX = (slotW * 2 - viewport.width) / 2;
    const offsetY = (slotH - scaledContentH) / 2 - safeTop * viewport.height;
    const tx = cropHalf === 'left' ? fullOffsetX : fullOffsetX - slotW;
    renderParams.transform = [1, 0, 0, 1, tx, offsetY];
  }

  const renderTask: RenderTask = page.render(renderParams);

  const onAbort = () => {
    try {
      renderTask.cancel();
    } catch {
      // Already finished
    }
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    await renderTask.promise;
    if (isSwap && !signal?.aborted) {
      if (canvas.width !== outW || canvas.height !== outH) {
        canvas.width = outW;
        canvas.height = outH;
      }
      const dstCtx = canvas.getContext('2d', { alpha: false });
      dstCtx?.drawImage(targetCanvas, 0, 0);
    }
  } catch (err) {
    const isCancelled =
      signal?.aborted ||
      (err instanceof Error && err.name === 'RenderingCancelledException');
    if (!isCancelled) {
      throw err;
    }
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (isSwap) {
      releaseCanvas(targetCanvas);
    }
  }

  return effectiveDpr;
}

export function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  try {
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    canvas.width = 0;
    canvas.height = 0;
  } catch {
    // Ignore cleanup errors
  }
}

export async function renderCoverDataUrl(
  doc: PDFDocumentProxy,
  maxWidth = 360
): Promise<string> {
  const page = await doc.getPage(1);
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = maxWidth / baseViewport.width;
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return '';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport }).promise;
  const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  releaseCanvas(canvas);
  return dataUrl;
}

export async function renderPageToBlob(
  doc: PDFDocumentProxy,
  pageNumber: number,
  maxDimension: number,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number,
  signal?: AbortSignal
): Promise<{ blob: Blob; width: number; height: number }> {
  const page = await doc.getPage(pageNumber);
  if (signal?.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }
  const baseViewport = page.getViewport({ scale: 1 });
  const longest = Math.max(baseViewport.width, baseViewport.height);
  const scale = maxDimension / longest;
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Unable to create offscreen canvas context');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const task = page.render({ canvasContext: ctx, viewport });
  const onAbort = () => task.cancel();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    await task.promise;
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }

  const width = canvas.width;
  const height = canvas.height;

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) {
          resolve(result);
        } else if (mimeType === 'image/webp') {
          // Fallback to JPEG if WebP encoding is unavailable
          canvas.toBlob(
            (jpg) => (jpg ? resolve(jpg) : reject(new Error('Failed to encode page image'))),
            'image/jpeg',
            quality
          );
        } else {
          reject(new Error('Failed to encode page image'));
        }
      },
      mimeType,
      quality
    );
  });

  releaseCanvas(canvas);
  return { blob, width, height };
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}
