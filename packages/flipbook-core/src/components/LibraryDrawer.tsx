import React from 'react';
import { BookOpen, HardDrive, Trash2, X } from 'lucide-react';
import { formatBytes, formatDisplayTitle, formatExpiryLabel } from '../storage';
import type { ExpiryPolicy, FlipbookMeta, StorageStats } from '../types';

interface LibraryDrawerProps {
  open: boolean;
  items: FlipbookMeta[];
  activeId: string | null;
  storageStats: StorageStats;
  onClose: () => void;
  onOpenDoc: (id: string) => void;
  onDeleteDoc: (id: string) => void;
  onChangeExpiry: (id: string, policy: ExpiryPolicy) => void;
  onClearAll: () => void;
}

export const LibraryDrawer: React.FC<LibraryDrawerProps> = ({
  open,
  items,
  activeId,
  storageStats,
  onClose,
  onOpenDoc,
  onDeleteDoc,
  onChangeExpiry,
  onClearAll,
}) => {
  if (!open) return null;

  const usagePercent =
    storageStats.quota > 0
      ? Math.min(100, (storageStats.usage / storageStats.quota) * 100)
      : 0;

  return (
    <>
      <div className="fb-backdrop" onClick={onClose} />
      <aside className="fb-drawer right" aria-label="Local flipbook library">
        <div className="fb-drawer-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <HardDrive size={14} strokeWidth={1.75} color="var(--fb-text-muted)" />
            Library <span className="fb-count-mono">{items.length}</span>
          </span>
          <button type="button" className="fb-btn" onClick={onClose} aria-label="Close library">
            <X size={15} />
          </button>
        </div>

        <div className="fb-drawer-body" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {items.length === 0 ? (
            <div className="fb-empty-state">No files stored locally.</div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className={`fb-lib-card${item.id === activeId ? ' active' : ''}`}
              >
                <div
                  className="fb-lib-cover"
                  onClick={() => {
                    onOpenDoc(item.id);
                    onClose();
                  }}
                >
                  {item.coverDataUrl ? (
                    <img src={item.coverDataUrl} alt={item.title} />
                  ) : (
                    <BookOpen size={22} />
                  )}
                </div>
                <div className="fb-lib-meta">
                  <div
                    className="fb-lib-title"
                    title={item.fileName}
                    onClick={() => {
                      onOpenDoc(item.id);
                      onClose();
                    }}
                  >
                    {formatDisplayTitle(item.title)}
                  </div>
                  <div className="fb-lib-info">
                    p.{item.lastPage}/{item.pageCount} &middot; {formatBytes(item.fileSize)}
                  </div>
                  <div className="fb-lib-info fb-lib-info-muted">{formatExpiryLabel(item)}</div>
                  <div className="fb-lib-actions">
                    <select
                      className="fb-select"
                      aria-label={`Retention policy for ${item.title}`}
                      value={item.expiryPolicy}
                      onChange={(e) =>
                        onChangeExpiry(item.id, e.target.value as ExpiryPolicy)
                      }
                    >
                      <option value="session">This session</option>
                      <option value="24h">24 hours</option>
                      <option value="manual">Manual clear</option>
                    </select>
                    <button
                      type="button"
                      className="fb-btn danger"
                      style={{ height: 26, minWidth: 26, padding: 0, marginLeft: 'auto' }}
                      onClick={() => onDeleteDoc(item.id)}
                      title="Delete from local storage"
                      aria-label={`Delete ${item.title}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="fb-drawer-footer">
          <div className="fb-storage-box">
            <div className="fb-storage-row">
              <span>Storage used</span>
              <span className="fb-storage-value">
                {formatBytes(storageStats.usage)}
                {storageStats.quota > 0 ? ` / ${formatBytes(storageStats.quota)}` : ''}
              </span>
            </div>
            {storageStats.quota > 0 && (
              <div className="fb-progress-track">
                <div
                  className="fb-progress-bar"
                  style={{ width: `${Math.max(usagePercent > 0 ? 2 : 0, usagePercent)}%` }}
                />
              </div>
            )}
          </div>
          {items.length > 0 && (
            <button
              type="button"
              className="fb-btn danger"
              style={{ width: '100%', border: '1px solid var(--fb-danger-border)' }}
              onClick={onClearAll}
            >
              <Trash2 size={13} />
              Clear storage
            </button>
          )}
        </div>
      </aside>
    </>
  );
};
