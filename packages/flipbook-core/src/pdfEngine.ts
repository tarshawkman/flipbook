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

export interface RenderPageOptions {
  targetWidth: number;
  targetHeight: number;
  dpr?: number;
  background?: string;
  signal?: AbortSignal;
}

/**
 * Renders a PDF page onto a canvas with high-DPI support and clean cancellation.
 */
export async function renderPageToCanvas(
  doc: PDFDocumentProxy,
  pageNumber: number,
  canvas: HTMLCanvasElement,
  options: RenderPageOptions
): Promise<void> {
  const { targetWidth, targetHeight, dpr = window.devicePixelRatio || 1, background = '#ffffff', signal } = options;
  if (signal?.aborted) return;

  const page = await doc.getPage(pageNumber);
  if (signal?.aborted) return;

  const baseViewport = page.getViewport({ scale: 1 });
  const clampedDpr = Math.min(Math.max(dpr, 1), 3);
  const fitScale = Math.min(
    (targetWidth * clampedDpr) / baseViewport.width,
    (targetHeight * clampedDpr) / baseViewport.height
  );
  const viewport = page.getViewport({ scale: Math.max(0.2, fitScale) });

  const canvasW = Math.max(1, Math.floor(viewport.width));
  const canvasH = Math.max(1, Math.floor(viewport.height));

  if (canvas.width !== canvasW || canvas.height !== canvasH) {
    canvas.width = canvasW;
    canvas.height = canvasH;
  }

  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;

  ctx.save();
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.restore();

  const renderTask: RenderTask = page.render({
    canvasContext: ctx,
    viewport,
  });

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
  } catch (err) {
    const isCancelled =
      signal?.aborted ||
      (err instanceof Error && err.name === 'RenderingCancelledException');
    if (!isCancelled) {
      throw err;
    }
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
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
