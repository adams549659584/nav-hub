import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Command,
  CornerDownLeft,
  Edit3,
  ExternalLink,
  Folder,
  FolderPlus,
  Lock,
  LogOut,
  Plus,
  Search,
  Settings,
  Sparkles,
} from 'lucide-react';
import { SEARCH_ENGINES } from '../utils/defaultData';
import { buildCommandSections, looksLikeUrl, normalizeOpenUrl } from '../utils/commandItems';
import { getCategoryIcon } from '../utils/categoryIcons';
import { isPinyinReady, preloadPinyin, subscribePinyinReady } from '../utils/matchText';
import ShortcutListIcon, { NAV_LIST_ITEM_STYLES } from './ShortcutListIcon';
import SearchEngineIcon from './SearchEngineIcon';

const COMMAND_ACTION_ICONS = {
  Check,
  Command,
  Edit3,
  ExternalLink,
  Folder,
  FolderPlus,
  Lock,
  LogOut,
  Plus,
  Search,
  Settings,
};

const EMPTY_COMMAND_SECTIONS = { sections: [], flat: [] };

export default function CommandPalette({
  open,
  onClose,
  shortcuts = [],
  shortcutIndex = null,
  categories = [],
  settings = {},
  isAdmin = false,
  isEditing = false,
  onOpenShortcut,
  onSearch,
  onOpenUrl,
  onGotoCategory,
  onOpenSettings,
  onToggleEdit,
  onAddShortcut,
  onAddCategory,
  onLogin,
  onLogout,
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [pinyinReady, setPinyinReady] = useState(isPinyinReady);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    if (isPinyinReady()) {
      setPinyinReady(true);
      return undefined;
    }
    return subscribePinyinReady(() => setPinyinReady(true));
  }, []);

  const { sections, flat } = useMemo(() => {
    if (!open) return EMPTY_COMMAND_SECTIONS;
    void pinyinReady;
    return buildCommandSections({
      query,
      shortcuts,
      shortcutIndex,
      categories,
      settings,
      isAdmin,
      isEditing,
    });
  }, [open, query, shortcuts, shortcutIndex, categories, settings, isAdmin, isEditing, pinyinReady]);

  useEffect(() => {
    if (!open) return;
    preloadPinyin();
    setQuery('');
    setActiveIndex(0);
    const t = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(t);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  // 列表变短时钳制下标，避免 is-active 对不上
  useEffect(() => {
    if (!flat.length) {
      setActiveIndex(0);
      return;
    }
    setActiveIndex((i) => (i >= flat.length ? flat.length - 1 : i < 0 ? 0 : i));
  }, [flat.length]);

  useEffect(() => {
    if (!open || activeIndex < 0 || !listRef.current) return;
    const el = listRef.current.querySelector(`[data-cmd-index="${activeIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  const runItem = (item) => {
    if (!item) return;
    switch (item.type) {
      case 'shortcut':
        onOpenShortcut?.(item.shortcut);
        break;
      case 'search':
        onSearch?.(item.engine, item.searchQuery);
        break;
      case 'open_url':
        onOpenUrl?.(item.url);
        break;
      case 'goto_category':
        onGotoCategory?.(item.categoryId);
        break;
      case 'open_settings':
        onOpenSettings?.();
        break;
      case 'toggle_edit':
        onToggleEdit?.();
        break;
      case 'add_shortcut':
        onAddShortcut?.();
        break;
      case 'add_category':
        onAddCategory?.();
        break;
      case 'login':
        onLogin?.();
        break;
      case 'logout':
        onLogout?.();
        break;
      default:
        break;
    }
    onClose?.();
  };

  const runDefault = () => {
    if (flat.length > 0) {
      runItem(flat[Math.min(activeIndex, flat.length - 1)] ?? flat[0]);
      return;
    }
    const q = query.trim();
    if (!q) {
      onClose?.();
      return;
    }
    if (looksLikeUrl(q)) {
      onOpenUrl?.(normalizeOpenUrl(q));
    } else {
      const engine =
        SEARCH_ENGINES.find((e) => e.id === settings.searchEngine) || SEARCH_ENGINES[0];
      onSearch?.(engine, q);
    }
    onClose?.();
  };

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose?.();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!flat.length) return;
      setActiveIndex((i) => (i + 1) % flat.length);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!flat.length) return;
      setActiveIndex((i) => (i - 1 + flat.length) % flat.length);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (flat.length) {
        runItem(flat[activeIndex] || flat[0]);
      } else {
        runDefault();
      }
    }
  };

  if (!open) return null;

  let runningIndex = -1;

  return createPortal(
    <div
      className="cmd-palette-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      role="presentation"
    >
      <div
        className="cmd-palette glass-card"
        role="dialog"
        aria-modal="true"
        aria-label="命令面板"
        onKeyDown={onKeyDown}
      >
        <div className="cmd-palette-input-row">
          <Search size={18} className="cmd-palette-search-icon" />
          <input
            ref={inputRef}
            className="cmd-palette-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索导航、网页或执行操作…"
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="cmd-palette-kbd">Esc</kbd>
        </div>

        <div className="cmd-palette-list" ref={listRef}>
          {flat.length === 0 ? (
            <div className="cmd-palette-empty">
              {query.trim() ? '无匹配结果，回车将使用默认搜索引擎' : '开始输入以搜索导航'}
            </div>
          ) : (
            sections.map((sec) => (
              <div key={sec.id} className="cmd-palette-section">
                <div className="nav-list-section-title">{sec.title}</div>
                {sec.items.map((item) => {
                  runningIndex += 1;
                  const idx = runningIndex;
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-cmd-index={idx}
                      className={`nav-list-item${active ? ' is-active' : ''}${
                        item.type === 'search' ? ' is-search-row' : ''
                      }`}
                      onMouseMove={() => {
                        // move 而非仅 enter：从键盘切到鼠标时也能立刻对齐单选
                        if (activeIndex !== idx) setActiveIndex(idx);
                      }}
                      onClick={() => runItem(item)}
                    >
                      {item.type === 'search' ? (
                        <span className="cmd-search-engine-icon" aria-hidden>
                          <SearchEngineIcon
                            id={item.engineId || item.engine?.id}
                            size={18}
                          />
                        </span>
                      ) : (
                        renderIcon(item)
                      )}
                      <span className="nav-list-item-text">
                        <span className="nav-list-item-title">{item.title}</span>
                        {item.subtitle && (
                          <span className="nav-list-item-sub">{item.subtitle}</span>
                        )}
                      </span>
                      <CornerDownLeft size={14} className="cmd-palette-enter-hint" />
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="cmd-palette-footer">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> 选择
          </span>
          <span>
            <kbd>Enter</kbd> 打开
          </span>
          <span>
            <kbd>⌘</kbd>
            <kbd>K</kbd> 面板
          </span>
        </div>
      </div>

      <style>{`
        ${NAV_LIST_ITEM_STYLES}

        .cmd-palette-overlay {
          position: fixed;
          inset: 0;
          /* 全局最高：压过设置/壁纸库全屏预览(400)、站内预览(80)等一切浮层 */
          z-index: 10000;
          display: flex;
          align-items: flex-start;
          justify-content: center;
          padding: min(18vh, 140px) 16px 24px;
          background: rgba(0, 0, 0, 0.5);
          -webkit-backdrop-filter: blur(10px) saturate(1.1);
          backdrop-filter: blur(10px) saturate(1.1);
          animation: cmdFadeIn 0.15s ease;
        }

        @keyframes cmdFadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }

        .cmd-palette {
          width: min(560px, calc(100vw - 24px));
          max-width: min(560px, calc(100vw - 24px));
          max-height: min(80dvh, 560px);
          overflow: hidden;
          display: flex;
          flex-direction: column;
          border-radius: 16px;
          overflow: hidden;
          border: 1px solid rgba(255, 255, 255, 0.12);
          box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
          animation: cmdScaleIn 0.2s cubic-bezier(0.22, 1, 0.36, 1);
        }

        @keyframes cmdScaleIn {
          from { opacity: 0; transform: translateY(-8px) scale(0.98); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }

        .cmd-palette-input-row {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 14px 16px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        }

        .cmd-palette-search-icon {
          color: rgba(255, 255, 255, 0.45);
          flex-shrink: 0;
        }

        .cmd-palette-input {
          flex: 1;
          min-width: 0;
          border: none;
          outline: none;
          background: transparent;
          color: #fff;
          font-size: 15px;
          line-height: 1.4;
        }

        .cmd-palette-input::placeholder {
          color: rgba(255, 255, 255, 0.35);
        }

        .cmd-palette-kbd {
          font-family: inherit;
          font-size: 11px;
          padding: 3px 7px;
          border-radius: 6px;
          background: rgba(255, 255, 255, 0.08);
          border: 1px solid rgba(255, 255, 255, 0.1);
          color: rgba(255, 255, 255, 0.45);
        }

        .cmd-palette-list {
          flex: 1;
          overflow-y: auto;
          padding: 8px;
        }

        .cmd-palette-empty {
          padding: 28px 16px;
          text-align: center;
          font-size: 13px;
          color: rgba(255, 255, 255, 0.4);
        }

        .cmd-palette-section {
          margin-bottom: 6px;
        }

        .cmd-search-engine-icon {
          width: 28px;
          height: 28px;
          flex-shrink: 0;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          line-height: 0;
        }

        .cmd-search-engine-icon svg {
          display: block;
        }

        .cmd-palette-enter-hint {
          opacity: 0;
          color: rgba(255, 255, 255, 0.45);
          flex-shrink: 0;
        }

        .nav-list-item.is-active .cmd-palette-enter-hint {
          opacity: 1;
        }

        .cmd-palette-footer {
          display: flex;
          flex-wrap: wrap;
          gap: 14px;
          padding: 10px 14px;
          border-top: 1px solid rgba(255, 255, 255, 0.08);
          font-size: 11.5px;
          color: rgba(255, 255, 255, 0.4);
        }

        .cmd-palette-footer kbd {
          font-family: inherit;
          font-size: 10.5px;
          padding: 1px 5px;
          margin: 0 2px;
          border-radius: 4px;
          background: rgba(255, 255, 255, 0.08);
          border: 1px solid rgba(255, 255, 255, 0.1);
        }

        @media (max-width: 768px) {
          .cmd-palette-overlay {
            /* 水平 + 垂直居中，兼顾安全区 */
            align-items: center;
            justify-content: center;
            padding: max(12px, env(safe-area-inset-top, 0px))
              max(12px, env(safe-area-inset-right, 0px))
              max(12px, env(safe-area-inset-bottom, 0px))
              max(12px, env(safe-area-inset-left, 0px));
          }
          .cmd-palette {
            width: min(560px, calc(100vw - 24px));
            max-width: min(560px, calc(100vw - 24px));
            max-height: min(80dvh, calc(100dvh - 24px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px)));
            margin: 0 auto;
          }
        }

      `}</style>
    </div>,
    document.body
  );
}

function renderIcon(item) {
  if (item.type === 'shortcut' && item.shortcut) {
    return <ShortcutListIcon shortcut={item.shortcut} />;
  }

  const name = item.icon || iconForType(item.type);
  const Cmp = COMMAND_ACTION_ICONS[name] || getCategoryIcon(name, Sparkles);
  return (
    <span className="nav-list-action-icon">
      <Cmp size={15} style={{ opacity: 0.9 }} />
    </span>
  );
}

function iconForType(type) {
  switch (type) {
    case 'search':
      return 'Search';
    case 'open_url':
      return 'ExternalLink';
    case 'goto_category':
      return 'Folder';
    default:
      return 'Command';
  }
}
