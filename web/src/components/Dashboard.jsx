import React, { useState, useEffect } from 'react';
import * as Icons from 'lucide-react';
import ShortcutIcon from './ShortcutIcon';

export default function Dashboard({
  shortcuts,
  isEditing,
  isAdmin = false,
  onDeleteShortcut,
  onEditShortcut,
  onUpdateShortcut,
  onOpenShortcut,
  onAddShortcutClick,
  onReorderShortcuts,
  settings,
  activeCategoryId,
}) {
  // App 已按当前分类过滤，这里不再二次 filter
  const list = shortcuts;
  const [dropTargetId, setDropTargetId] = useState(null);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1200
  );

  useEffect(() => {
    const mediaCompact = window.matchMedia('(max-width: 479px)');
    const mediaMobile = window.matchMedia('(max-width: 768px)');
    const syncViewportWidth = () => setViewportWidth(window.innerWidth);
    syncViewportWidth();
    mediaCompact.addEventListener('change', syncViewportWidth);
    mediaMobile.addEventListener('change', syncViewportWidth);
    window.addEventListener('resize', syncViewportWidth);
    return () => {
      mediaCompact.removeEventListener('change', syncViewportWidth);
      mediaMobile.removeEventListener('change', syncViewportWidth);
      window.removeEventListener('resize', syncViewportWidth);
    };
  }, []);

  const settingsColumns = settings.columns || 6;
  // Clamp columns on narrow viewports so tiles stay tappable
  let effectiveColumns = settingsColumns;
  if (viewportWidth < 480) {
    effectiveColumns = Math.min(settingsColumns, 4);
  } else if (viewportWidth <= 768) {
    effectiveColumns = Math.min(settingsColumns, 5);
  }

  const getRowHeight = () => {
    switch (settings.iconSize) {
      case 'small': return 82;
      case 'large': return 114;
      default: return 98;
    }
  };

  const handleDropOnShortcut = (fromId, toId) => {
    setDropTargetId(null);
    onReorderShortcuts?.(fromId, toId);
  };

  return (
    <div className="dashboard-container">
      <div
        className="shortcuts-area"
        style={{
          maxWidth: settings.maxWidth === 'none' || !settings.maxWidth ? '100%' : `${settings.maxWidth}px`,
          width: '100%',
          marginLeft: 'auto',
          marginRight: 'auto',
        }}
      >
        <div
          className="shortcuts-grid"
          style={{
            gridTemplateColumns: `repeat(${effectiveColumns}, minmax(0, 1fr))`,
            gridAutoRows: `${getRowHeight()}px`,
            gap: `${settings.gap || 24}px`,
          }}
          onDragLeave={() => setDropTargetId(null)}
        >
          {list.map((shortcut) => (
            <ShortcutIcon
              key={shortcut.id}
              shortcut={shortcut}
              isEditing={isEditing}
              isAdmin={isAdmin}
              onDelete={onDeleteShortcut}
              onEditClick={onEditShortcut}
              onOpen={
                shortcut.openMode === 'iframe' && viewportWidth > 768
                  ? onOpenShortcut
                  : undefined
              }
              onUpdate={onUpdateShortcut}
              settings={settings}
              isDropTarget={isEditing && dropTargetId === shortcut.id}
              onDragOverShortcut={(id) => isEditing && setDropTargetId(id)}
              onDropOnShortcut={handleDropOnShortcut}
              sourceCategoryId={activeCategoryId}
            />
          ))}

          {isAdmin && (
            <div
              className="add-shortcut-tile-wrapper"
              role="button"
              tabIndex={0}
              onClick={onAddShortcutClick}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onAddShortcutClick();
                }
              }}
              title="添加快捷方式"
              style={{ cursor: 'pointer' }}
            >
              <div
                className="add-shortcut-tile"
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: settings.iconRadius || '16px',
                }}
              >
                <Icons.Plus size={24} />
              </div>
              <span className="add-shortcut-label">添加</span>
            </div>
          )}
        </div>
      </div>

      <style>{`
        .dashboard-container {
          display: flex;
          width: 100%;
          gap: 32px;
          flex: 1;
          align-items: flex-start;
          padding: 0 10px;
        }

        .shortcuts-area {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 32px;
        }

        .shortcuts-grid {
          display: grid;
          grid-auto-flow: dense;
          align-items: stretch;
          justify-items: stretch;
          width: 100%;
        }

        .add-shortcut-tile-wrapper {
          position: relative;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 6px;
          cursor: pointer;
          width: 100%;
          height: 100%;
          transition: transform 0.2s ease;
        }

        .add-shortcut-tile-wrapper:hover {
          transform: translateY(-4px);
        }

        .add-shortcut-tile {
          display: flex;
          align-items: center;
          justify-content: center;
          background: rgba(255, 255, 255, 0.08);
          border: 1px dashed rgba(255, 255, 255, 0.3);
          color: rgba(255, 255, 255, 0.6);
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
          transition: all 0.2s ease;
        }

        .add-shortcut-tile-wrapper:hover .add-shortcut-tile {
          background: rgba(255, 255, 255, 0.15);
          border-color: rgba(255, 255, 255, 0.6);
          color: #fff;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
        }

        .add-shortcut-label {
          font-size: 11px;
          color: rgba(255, 255, 255, 0.65);
          text-shadow: 0 2px 4px rgba(0, 0, 0, 0.8);
          white-space: nowrap;
        }

        @media (max-width: 960px) {
          .dashboard-container {
            flex-direction: column;
            align-items: center;
          }

          .shortcuts-area {
            width: 100%;
            max-width: 560px;
          }
        }

        @media (max-width: 768px) {
          .dashboard-container {
            padding: 0 2px;
            gap: 16px;
          }

          .shortcuts-area {
            max-width: 100%;
            gap: 20px;
          }
        }

        @media (max-width: 480px) {
          .dashboard-container {
            padding: 0;
          }

          .add-shortcut-label {
            font-size: 10px;
          }
        }
      `}</style>
    </div>
  );
}
