import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { ExpiryPolicy, FlipbookMeta, StorageStats, ThemeMode } from './types';

interface FlipbookDB extends DBSchema {
  meta: {
    key: string;
    value: FlipbookMeta;
    indexes: { 'by-lastOpened': number };
  };
  files: {
    key: string;
    value: { id: string; data: ArrayBuffer };
  };
  settings: {
    key: string;
    value: unknown;
  };
}

const DB_NAME = 'flipbook-suite-db';
const DB_VERSION = 1;
const SESSION_KEY = 'flipbook-suite-session-id';
const DAY_MS = 24 * 60 * 60 * 1000;

let dbPromise: Promise<IDBPDatabase<FlipbookDB>> | null = null;
let cachedSessionId: string | null = null;

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `fb-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getSessionId(): string {
  if (cachedSessionId) return cachedSessionId;
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing) {
      cachedSessionId = existing;
      return existing;
    }
    const created = generateId();
    window.sessionStorage.setItem(SESSION_KEY, created);
    cachedSessionId = created;
    return created;
  } catch {
    cachedSessionId = generateId();
    return cachedSessionId;
  }
}

export function computeExpiresAt(policy: ExpiryPolicy, now = Date.now()): number | null {
  if (policy === '24h') return now + DAY_MS;
  return null;
}

async function getDB(): Promise<IDBPDatabase<FlipbookDB>> {
  if (!dbPromise) {
    dbPromise = openDB<FlipbookDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('meta')) {
          const metaStore = db.createObjectStore('meta', { keyPath: 'id' });
          metaStore.createIndex('by-lastOpened', 'lastOpenedAt');
        }
        if (!db.objectStoreNames.contains('files')) {
          db.createObjectStore('files', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
      },
    });
  }
  return dbPromise;
}

export interface PurgeOptions {
  /**
   * When true, 'session' documents from a different sessionStorage ID are purged.
   * Set false in extension popups/viewer tabs where each window has its own sessionStorage.
   */
  enforceSessionExpiry?: boolean;
}

export async function purgeExpiredFlipbooks(options: PurgeOptions = {}): Promise<number> {
  const { enforceSessionExpiry = true } = options;
  const db = await getDB();
  const now = Date.now();
  const currentSessionId = getSessionId();
  const all = await db.getAll('meta');

  const expiredIds: string[] = [];
  for (const item of all) {
    if (item.expiryPolicy === '24h' && item.expiresAt !== null && item.expiresAt <= now) {
      expiredIds.push(item.id);
    } else if (
      enforceSessionExpiry &&
      item.expiryPolicy === 'session' &&
      item.sessionId &&
      item.sessionId !== currentSessionId
    ) {
      expiredIds.push(item.id);
    }
  }

  if (expiredIds.length === 0) return 0;

  const tx = db.transaction(['meta', 'files'], 'readwrite');
  for (const id of expiredIds) {
    await tx.objectStore('meta').delete(id);
    await tx.objectStore('files').delete(id);
  }
  await tx.done;
  return expiredIds.length;
}

export async function saveFlipbook(meta: FlipbookMeta, data: ArrayBuffer): Promise<FlipbookMeta> {
  const db = await getDB();
  const stored: FlipbookMeta = {
    ...meta,
    sessionId: meta.expiryPolicy === 'session' ? (meta.sessionId ?? getSessionId()) : undefined,
    expiresAt: computeExpiresAt(meta.expiryPolicy, meta.createdAt),
  };
  const tx = db.transaction(['meta', 'files'], 'readwrite');
  await tx.objectStore('meta').put(stored);
  await tx.objectStore('files').put({ id: stored.id, data: data.slice(0) });
  await tx.done;
  return stored;
}

export async function listFlipbooks(options: PurgeOptions = {}): Promise<FlipbookMeta[]> {
  await purgeExpiredFlipbooks(options);
  const db = await getDB();
  const items = await db.getAllFromIndex('meta', 'by-lastOpened');
  return items.reverse();
}

export async function getFlipbookMeta(id: string): Promise<FlipbookMeta | undefined> {
  const db = await getDB();
  return db.get('meta', id);
}

export async function getFlipbookData(id: string): Promise<ArrayBuffer | undefined> {
  const db = await getDB();
  const record = await db.get('files', id);
  return record ? record.data.slice(0) : undefined;
}

export async function updateFlipbookProgress(id: string, lastPage: number): Promise<void> {
  const db = await getDB();
  const meta = await db.get('meta', id);
  if (!meta) return;
  meta.lastPage = lastPage;
  meta.lastOpenedAt = Date.now();
  await db.put('meta', meta);
}

export async function toggleFlipbookBookmark(id: string, pageNumber: number): Promise<number[]> {
  const db = await getDB();
  const meta = await db.get('meta', id);
  if (!meta) return [];
  const set = new Set(meta.bookmarks);
  if (set.has(pageNumber)) {
    set.delete(pageNumber);
  } else {
    set.add(pageNumber);
  }
  const updated = Array.from(set).sort((a, b) => a - b);
  meta.bookmarks = updated;
  await db.put('meta', meta);
  return updated;
}

export async function updateFlipbookExpiry(
  id: string,
  expiryPolicy: ExpiryPolicy
): Promise<FlipbookMeta | undefined> {
  const db = await getDB();
  const meta = await db.get('meta', id);
  if (!meta) return undefined;
  meta.expiryPolicy = expiryPolicy;
  meta.expiresAt = computeExpiresAt(expiryPolicy);
  meta.sessionId = expiryPolicy === 'session' ? getSessionId() : undefined;
  await db.put('meta', meta);
  return meta;
}

export async function deleteFlipbook(id: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['meta', 'files'], 'readwrite');
  await tx.objectStore('meta').delete(id);
  await tx.objectStore('files').delete(id);
  await tx.done;
}

export async function clearAllFlipbooks(): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['meta', 'files'], 'readwrite');
  await tx.objectStore('meta').clear();
  await tx.objectStore('files').clear();
  await tx.done;
}

export async function getStorageStats(): Promise<StorageStats> {
  const db = await getDB();
  const count = await db.count('meta');
  if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
    try {
      const estimate = await navigator.storage.estimate();
      return {
        usage: estimate.usage ?? 0,
        quota: estimate.quota ?? 0,
        count,
      };
    } catch {
      // Fallback below
    }
  }
  const all = await db.getAll('meta');
  const approxUsage = all.reduce((sum, item) => sum + item.fileSize, 0);
  return { usage: approxUsage, quota: 0, count };
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  try {
    const db = await getDB();
    const val = await db.get('settings', key);
    return val !== undefined ? (val as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  try {
    const db = await getDB();
    await db.put('settings', value, key);
  } catch {
    // Ignore storage errors for preferences
  }
}

export async function getPreferredTheme(): Promise<ThemeMode> {
  return getSetting<ThemeMode>('theme', 'dark');
}

export async function setPreferredTheme(theme: ThemeMode): Promise<void> {
  return setSetting<ThemeMode>('theme', theme);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value >= 10 || unit === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
}

export function formatExpiryLabel(meta: FlipbookMeta): string {
  if (meta.expiryPolicy === 'session') return 'This session';
  if (meta.expiryPolicy === 'manual') return 'Kept until cleared';
  if (meta.expiresAt) {
    const remainingMs = meta.expiresAt - Date.now();
    if (remainingMs <= 0) return 'Expiring soon';
    const hours = Math.ceil(remainingMs / (60 * 60 * 1000));
    return `Expires in ~${hours}h`;
  }
  return '24 hours';
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_HASH_PATTERN = /^[0-9a-f]{24,}$/i;

export function formatDisplayTitle(rawTitle: string): string {
  const cleaned = rawTitle.replace(/\.pdf$/i, '').trim();
  if (!cleaned) return 'Untitled Document';
  if (UUID_PATTERN.test(cleaned) || HEX_HASH_PATTERN.test(cleaned)) {
    return `Document · ${cleaned.slice(0, 6)}`;
  }
  return cleaned;
}
