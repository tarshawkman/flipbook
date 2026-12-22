import React from 'react';
import { ListTree, X } from 'lucide-react';
import type { OutlineItem } from '../types';

interface OutlineDrawerProps {
  open: boolean;
  outline: OutlineItem[];
  onClose: () => void;
  onJumpToPage: (pageNumber: number) => void;
}

const OutlineList: React.FC<{
  items: OutlineItem[];
  depth: number;
  onJump: (pageNumber: number) => void;
}> = ({ items, depth, onJump }) => {
  return (
    <ul className="fb-outline-list">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            className="fb-outline-btn"
            style={{ paddingLeft: 10 + depth * 14 }}
            disabled={!item.pageNumber}
            onClick={() => item.pageNumber && onJump(item.pageNumber)}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {item.title}
            </span>
            {item.pageNumber && <span className="fb-outline-page">{item.pageNumber}</span>}
          </button>
          {item.children.length > 0 && (
            <OutlineList items={item.children} depth={depth + 1} onJump={onJump} />
          )}
        </li>
      ))}
    </ul>
  );
};

export const OutlineDrawer: React.FC<OutlineDrawerProps> = ({
  open,
  outline,
  onClose,
  onJumpToPage,
}) => {
  if (!open) return null;
  return (
    <>
      <div className="fb-backdrop" onClick={onClose} />
      <aside className="fb-drawer left" aria-label="Table of contents">
        <div className="fb-drawer-header">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            <ListTree size={14} strokeWidth={1.75} color="var(--fb-text-muted)" />
            Outline
          </span>
          <button type="button" className="fb-btn" onClick={onClose} aria-label="Close outline">
            <X size={16} />
          </button>
        </div>
        <div className="fb-drawer-body">
          {outline.length === 0 ? (
            <div className="fb-empty-state">
              This PDF does not contain an embedded Table of Contents.
            </div>
          ) : (
            <OutlineList
              items={outline}
              depth={0}
              onJump={(p) => {
                onJumpToPage(p);
                onClose();
              }}
            />
          )}
        </div>
      </aside>
    </>
  );
};
