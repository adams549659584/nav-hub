import React, { useState, useRef } from 'react';
import * as Icons from 'lucide-react';
import ActionMenu from './ActionMenu';

function tileTextColor(bgColor) {
  if (!bgColor) return '#fff';
  const clean = bgColor.toLowerCase().trim();
  if (clean === '#ffffff' || clean === '#fff' || clean === 'white') {
    return '#1e293b';
  }
  return '#fff';
}

function tileBackground(bgColor) {
  if (!bgColor) return 'transparent';
  return bgColor;
}

export default function ShortcutIcon({
  shortcut,
  isEditing,
  isAdmin = false,
  onDelete,
  onEditClick,
  onOpen,
  settings,
  onDragOverShortcut,
  onDropOnShortcut,
  isDropTarget = false,
  /** 当前侧栏分类（拖到其他分类时用于「移出源分类」） */
  sourceCategoryId,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchorPoint, setMenuAnchorPoint] = useState(null);
  const [imageError, setImageError] = useState(false);
  const didDragRef = useRef(false);

  const isUrlLink = !isEditing && !onOpen && Boolean(shortcut.url);

  const handlePrimaryClick = (e) => {
    if (didDragRef.current) {
      didDragRef.current = false;
      e.preventDefault();
      return;
    }
    if (menuOpen) {
      setMenuOpen(false);
      setMenuAnchorPoint(null);
      e.preventDefault();
      return;
    }

    if (isEditing) {
      e.preventDefault();
      onEditClick(shortcut);
    } else if (onOpen) {
      onOpen(shortcut);
    } else if (!isUrlLink && shortcut.url) {
      window.open(shortcut.url, '_blank', 'noopener,noreferrer');
    }
  };

  const handleContextMenu = (e) => {
    // 访客无编辑权限，使用浏览器默认行为即可
    if (!isAdmin) return;
    e.preventDefault();
    setMenuAnchorPoint({ x: e.clientX, y: e.clientY });
    setMenuOpen(true);
  };

  const handleMenuOpenChange = (nextOpen) => {
    if (!nextOpen) {
      setMenuAnchorPoint(null);
    }
    setMenuOpen(nextOpen);
  };

  const handleDeleteClick = (e) => {
    e.stopPropagation();
    onDelete(shortcut.id);
    setMenuOpen(false);
    setMenuAnchorPoint(null);
  };

  const getIconSizeClass = () => {
    switch (settings.iconSize) {
      case 'small': return 'size-sm';
      case 'large': return 'size-lg';
      default: return 'size-md';
    }
  };

  const handleDragStart = (e) => {
    if (!isEditing) {
      e.preventDefault();
      return;
    }
    didDragRef.current = true;
    e.dataTransfer.setData('application/x-shortcut-id', String(shortcut.id));
    if (sourceCategoryId != null && sourceCategoryId !== '') {
      e.dataTransfer.setData('application/x-from-category-id', String(sourceCategoryId));
    }
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(shortcut.id));
  };

  const handleDragOver = (e) => {
    if (!isEditing) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    onDragOverShortcut?.(shortcut.id);
  };

  const handleDrop = (e) => {
    if (!isEditing) return;
    e.preventDefault();
    e.stopPropagation();
    const fromId = Number(e.dataTransfer.getData('application/x-shortcut-id'));
    if (fromId && fromId !== shortcut.id) {
      onDropOnShortcut?.(fromId, shortcut.id);
    }
  };

  const displayName = shortcut.name || '';
  const menuItems = isAdmin
    ? [
        {
          id: 'edit',
          label: '编辑网址',
          icon: <Icons.Edit3 size={12} style={{ opacity: 0.8 }} aria-hidden="true" />,
          onSelect: () => onEditClick(shortcut),
        },
        {
          id: 'delete',
          label: '删除链接',
          icon: <Icons.Trash2 size={12} aria-hidden="true" />,
          danger: true,
          onSelect: () => onDelete(shortcut.id),
        },
      ]
    : [];

  const primaryContent = (
    <>
      <div
        className={`shortcut-tile ${getIconSizeClass()}${
          shortcut.favicon && !imageError ? ' has-favicon' : ''
        }${!shortcut.bgColor ? ' is-transparent' : ''}`}
        style={{
          backgroundColor: tileBackground(shortcut.bgColor),
          color: tileTextColor(shortcut.bgColor),
          borderRadius: settings.iconRadius || '16px',
        }}
      >
        {shortcut.favicon && !imageError ? (
          <img
            src={shortcut.favicon}
            alt=""
            className="shortcut-favicon-img"
            onError={() => setImageError(true)}
          />
        ) : shortcut.letter ? (
          <span className="shortcut-letter">{shortcut.letter}</span>
        ) : (
          <Icons.Link size={24} aria-hidden="true" />
        )}
      </div>
      <span className="shortcut-name">{displayName}</span>
    </>
  );

  return (
    <div
      className={`shortcut-item-wrapper ${isEditing ? 'wiggle' : ''} size-x-1 size-y-1${
        isDropTarget ? ' is-drop-target' : ''
      }${menuOpen ? ' is-menu-open' : ''}`}
      draggable={!!isEditing}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onContextMenu={isAdmin ? handleContextMenu : undefined}
      style={{
        gridColumn: 'span 1',
        gridRow: 'span 1',
        cursor: isEditing ? 'grab' : 'default',
      }}
    >
      {/* 1x1 Standard Shortcut primary control (sibling of delete badge & action menu) */}
      {isUrlLink ? (
        <a
          className="shortcut-primary-action layout-1x1 flex-center-col"
          href={shortcut.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={handlePrimaryClick}
          aria-label={displayName || shortcut.url}
        >
          {primaryContent}
        </a>
      ) : (
        <button
          type="button"
          className="shortcut-primary-action layout-1x1 flex-center-col"
          onClick={handlePrimaryClick}
          aria-label={isEditing && displayName ? `编辑 ${displayName}` : displayName || shortcut.url}
        >
          {primaryContent}
        </button>
      )}

      {/* Unified Edit Delete Badge overlay for all cards */}
      {isEditing && (
        <button
          className="delete-badge flex-center"
          onClick={handleDeleteClick}
          type="button"
          title="删除"
          aria-label={displayName ? `删除 ${displayName}` : '删除'}
        >
          <Icons.X size={10} strokeWidth={3} aria-hidden="true" />
        </button>
      )}

      {/* 仅管理员显示共享操作菜单（键盘可达 + 支持右键打开） */}
      {isAdmin && (
        <ActionMenu
          items={menuItems}
          triggerClassName="shortcut-menu-trigger flex-center"
          triggerLabel={displayName ? `快捷方式选项：${displayName}` : '快捷方式选项'}
          placement="bottom-end"
          isOpen={menuOpen}
          onOpenChange={handleMenuOpenChange}
          anchorPoint={menuAnchorPoint}
        />
      )}

      <style>{`
        .shortcut-item-wrapper {
          position: relative;
          transition: transform 0.2s ease, box-shadow 0.2s;
          width: 100%;
          height: 100%;
          z-index: 1;
        }

        .shortcut-item-wrapper:hover,
        .shortcut-item-wrapper:focus-within {
          z-index: 40;
        }

        .shortcut-item-wrapper.is-menu-open {
          z-index: 50;
        }

        .shortcut-item-wrapper:hover:not(.wiggle) {
          transform: translateY(-4px);
        }

        .shortcut-item-wrapper.is-drop-target {
          outline: 2px dashed rgba(59, 130, 246, 0.85);
          outline-offset: 4px;
          border-radius: 12px;
        }

        .shortcut-item-wrapper.wiggle {
          cursor: grab;
        }

        .shortcut-item-wrapper.wiggle:active {
          cursor: grabbing;
        }

        .shortcut-primary-action {
          background: none;
          border: none;
          padding: 0;
          color: inherit;
          text-decoration: none;
          font: inherit;
          cursor: pointer;
          border-radius: 12px;
        }

        .shortcut-item-wrapper.wiggle .shortcut-primary-action {
          cursor: grab;
        }

        .shortcut-item-wrapper.wiggle:active .shortcut-primary-action {
          cursor: grabbing;
        }

        .shortcut-primary-action:focus-visible {
          outline: 2px solid rgba(96, 165, 250, 0.9);
          outline-offset: 2px;
        }

        .flex-center-col {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          height: 100%;
          width: 100%;
        }

        /* 1x1 standard link tile */
        .layout-1x1 {
          position: relative;
          width: 100%;
          height: 100%;
          gap: 6px;
        }

        .shortcut-tile {
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
          position: relative;
          transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
          cursor: pointer;
          overflow: hidden;
        }

        .shortcut-tile.is-transparent:not(.has-favicon) {
          background-color: rgba(255, 255, 255, 0.08);
          box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
        }

        .shortcut-tile.has-favicon {
          padding: 0;
        }

        .shortcut-favicon-img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }

        .shortcut-item-wrapper:hover:not(.wiggle) .shortcut-tile {
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
          filter: brightness(1.1);
        }

        /* Icon sizing config */
        .size-sm { width: 44px; height: 44px; font-size: 15px; }
        .size-md { width: 56px; height: 56px; font-size: 19px; }
        .size-lg { width: 68px; height: 68px; font-size: 23px; }

        .shortcut-letter {
          font-weight: bold;
          text-shadow: 0 2px 4px rgba(0, 0, 0, 0.25);
        }

        .shortcut-name {
          position: relative;
          z-index: 2;
          display: block;
          box-sizing: border-box;
          max-width: 100%;
          line-height: 1.4;
          padding: 2px 0;
          font-size: 11px;
          font-weight: 400;
          color: rgba(255, 255, 255, 0.88);
          text-align: center;
          text-shadow: 0 1px 3px rgba(0, 0, 0, 0.75);
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          border-radius: 8px;
          border: 1px solid transparent;
          background: transparent;
          transition:
            max-width 0.28s cubic-bezier(0.22, 1, 0.36, 1),
            padding 0.22s ease,
            background 0.22s ease,
            border-color 0.22s ease,
            box-shadow 0.22s ease,
            text-shadow 0.2s ease;
        }

        /* 悬停：名称展开为克制毛玻璃标签 */
        .shortcut-item-wrapper:hover .shortcut-name {
          z-index: 50;
          max-width: min(220px, 48vw);
          width: max-content;
          padding: 4px 10px;
          overflow: visible;
          text-overflow: clip;
          color: rgba(255, 255, 255, 0.96);
          text-shadow: none;
          background: rgba(20, 20, 24, 0.72);
          -webkit-backdrop-filter: blur(14px);
          backdrop-filter: blur(14px);
          border-color: rgba(255, 255, 255, 0.12);
          box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28);
        }

        /* 管理员快捷方式操作菜单触发按钮 */
        .shortcut-menu-trigger {
          position: absolute;
          top: -6px;
          right: -6px;
          width: 22px;
          height: 22px;
          padding: 0;
          border-radius: 50%;
          border: 1px solid rgba(255, 255, 255, 0.16);
          background: rgba(15, 23, 42, 0.82);
          color: rgba(255, 255, 255, 0.85);
          cursor: pointer;
          z-index: 80;
          opacity: 0;
          transition: opacity 0.15s ease, background 0.15s ease, color 0.15s ease, transform 0.15s ease;
          box-shadow: 0 2px 6px rgba(0, 0, 0, 0.35);
        }

        .shortcut-item-wrapper.wiggle .shortcut-menu-trigger {
          left: -6px;
          right: auto;
        }

        .shortcut-item-wrapper:hover .shortcut-menu-trigger,
        .shortcut-item-wrapper:focus-within .shortcut-menu-trigger,
        .shortcut-menu-trigger:focus-visible,
        .shortcut-menu-trigger[aria-expanded="true"] {
          opacity: 1;
        }

        .shortcut-menu-trigger:hover {
          background: rgba(30, 41, 59, 0.95);
          color: #ffffff;
          transform: scale(1.08);
        }

        .shortcut-menu-trigger:focus-visible {
          outline: 2px solid rgba(96, 165, 250, 0.95);
          outline-offset: 1px;
          color: #ffffff;
        }

        .delete-badge {
          position: absolute;
          top: -6px;
          right: -6px;
          width: 18px;
          height: 18px;
          background: #ef4444;
          color: white;
          border: none;
          border-radius: 50%;
          cursor: pointer;
          z-index: 80;
          box-shadow: 0 2px 6px rgba(239, 68, 68, 0.4);
        }

        .delete-badge:hover {
          transform: scale(1.15);
          background: #dc2626;
        }

        .delete-badge:focus-visible {
          outline: 2px solid #ffffff;
          outline-offset: 1px;
          transform: scale(1.15);
        }
      `}</style>
    </div>
  );
}
