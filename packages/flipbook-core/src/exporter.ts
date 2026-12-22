import JSZip from 'jszip';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { blobToDataUrl, renderPageToBlob } from './pdfEngine';
import {
  buildStandaloneHtml,
  STANDALONE_VIEWER_CSS,
  STANDALONE_VIEWER_JS,
} from './standalonePlayer';
import type { ExportOptions, ExportProgress, ExportQuality } from './types';

interface QualityPreset {
  maxDimension: number;
  compression: number;
  label: string;
}

export const EXPORT_QUALITY_PRESETS: Record<ExportQuality, QualityPreset> = {
  low: { maxDimension: 1000, compression: 0.68, label: 'Low (compact)' },
  medium: { maxDimension: 1500, compression: 0.82, label: 'Medium (balanced)' },
  high: { maxDimension: 2200, compression: 0.9, label: 'High (crisp)' },
};

function sanitizeFileSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || 'flipbook';
}

export interface ExportResult {
  blob: Blob;
  fileName: string;
}

export async function exportFlipbook(
  doc: PDFDocumentProxy,
  aspectRatio: number,
  options: ExportOptions,
  onProgress?: (progress: ExportProgress) => void,
  signal?: AbortSignal
): Promise<ExportResult> {
  const preset = EXPORT_QUALITY_PRESETS[options.quality];
  const mimeType = options.format === 'webp' ? 'image/webp' : 'image/jpeg';
  const totalPages = doc.numPages;
  const slug = sanitizeFileSlug(options.title);

  if (options.mode === 'single-html') {
    const pages: string[] = [];
    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      if (signal?.aborted) {
        throw new DOMException('Export cancelled', 'AbortError');
      }
      onProgress?.({
        phase: 'rendering',
        currentPage: pageNum,
        totalPages,
        message: `Rendering page ${pageNum} of ${totalPages}…`,
      });
      const { blob } = await renderPageToBlob(
        doc,
        pageNum,
        preset.maxDimension,
        mimeType,
        preset.compression,
        signal
      );
      const dataUrl = await blobToDataUrl(blob);
      pages.push(dataUrl);
      // Yield to UI thread so progress bar & Cancel stay responsive
      await new Promise((r) => setTimeout(r, 0));
    }

    onProgress?.({
      phase: 'packaging',
      currentPage: totalPages,
      totalPages,
      message: 'Building standalone HTML file…',
    });

    const html = buildStandaloneHtml({
      title: options.title,
      aspectRatio,
      pages,
      includeSound: options.includeSound,
      inlineAssets: true,
    });

    onProgress?.({
      phase: 'done',
      currentPage: totalPages,
      totalPages,
      message: 'Export complete!',
    });

    return {
      blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
      fileName: `${slug}-flipbook.html`,
    };
  }

  // Static .zip bundle mode
  const zip = new JSZip();
  const pagesFolder = zip.folder('pages');
  if (!pagesFolder) throw new Error('Could not create pages folder in zip archive');

  const pagePaths: string[] = [];
  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    if (signal?.aborted) {
      throw new DOMException('Export cancelled', 'AbortError');
    }
    onProgress?.({
      phase: 'rendering',
      currentPage: pageNum,
      totalPages,
      message: `Rendering page ${pageNum} of ${totalPages}…`,
    });
    const { blob } = await renderPageToBlob(
      doc,
      pageNum,
      preset.maxDimension,
      mimeType,
      preset.compression,
      signal
    );
    const actualExt = blob.type === 'image/webp' ? 'webp' : 'jpg';
    const fileName = `page-${String(pageNum).padStart(3, '0')}.${actualExt}`;
    pagesFolder.file(fileName, blob);
    pagePaths.push(`pages/${fileName}`);
    await new Promise((r) => setTimeout(r, 0));
  }

  if (signal?.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }

  onProgress?.({
    phase: 'packaging',
    currentPage: totalPages,
    totalPages,
    message: 'Compressing static HTML5 bundle…',
  });

  const indexHtml = buildStandaloneHtml({
    title: options.title,
    aspectRatio,
    pages: pagePaths,
    includeSound: options.includeSound,
    inlineAssets: false,
  });

  zip.file('index.html', indexHtml);
  zip.file('viewer.css', STANDALONE_VIEWER_CSS);
  zip.file('viewer.js', STANDALONE_VIEWER_JS);

  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 5 },
  });

  onProgress?.({
    phase: 'done',
    currentPage: totalPages,
    totalPages,
    message: 'Export complete!',
  });

  return {
    blob: zipBlob,
    fileName: `${slug}-flipbook.zip`,
  };
}

export function triggerBrowserBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}
