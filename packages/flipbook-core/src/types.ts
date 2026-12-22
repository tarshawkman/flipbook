export type ExpiryPolicy = 'session' | '24h' | 'manual';

export type ThemeMode = 'dark' | 'light';

export type SpreadMode = 'auto' | 'double' | 'single';

export type ExportFormat = 'webp' | 'jpeg';

export type ExportQuality = 'low' | 'medium' | 'high';

export type ExportMode = 'single-html' | 'zip';

export interface OutlineItem {
  id: string;
  title: string;
  pageNumber: number | null;
  children: OutlineItem[];
}

export interface FlipbookMeta {
  id: string;
  title: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  width: number;
  height: number;
  aspectRatio: number;
  lastPage: number;
  bookmarks: number[];
  createdAt: number;
  lastOpenedAt: number;
  expiryPolicy: ExpiryPolicy;
  expiresAt: number | null;
  sessionId?: string;
  coverDataUrl?: string;
  sourceUrl?: string;
}

export interface StorageStats {
  usage: number;
  quota: number;
  count: number;
}

export interface ExportOptions {
  mode: ExportMode;
  format: ExportFormat;
  quality: ExportQuality;
  title: string;
  includeSound: boolean;
}

export interface ExportProgress {
  phase: 'rendering' | 'packaging' | 'done';
  currentPage: number;
  totalPages: number;
  message: string;
}

export interface LoadedDocument {
  meta: FlipbookMeta;
  outline: OutlineItem[];
  bytes: ArrayBuffer;
}

export interface DownloadResult {
  fileName: string;
  sizeBytes: number;
}

export type SaveExportFn = (
  blob: Blob,
  fileName: string
) => Promise<void>;
