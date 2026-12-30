import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';

const VIEWPORT_PADDING = 8;

/**
 * Accessible popup ActionMenu implementing the WAI-ARIA Menu Button pattern.
 * Supports trigger click/keyboard open, optional controlled state + viewport anchorPoint
 * (e.g. for right-click context menus), ArrowUp/ArrowDown/Home/End navigation,
 * Escape dismissal with focus restoration, and outside-click dismissal.
 */
export default function ActionMenu({
  items = [],
  triggerLabel = '更多操作',
  menuLabel,
  triggerClassName = '',
  triggerContent,
  placement = 'bottom-start',
  isOpen: controlledOpen,
  onOpenChange,
  anchorPoint = null,
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const menuId = useId();
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const itemRefs = useRef([]);
  const initialFocusIndexRef = useRef(0);
  const hasFocusedOnOpenRef = useRef(false);
  const [coords, setCoords] = useState({ left: 0, top: 0, ready: false });

  const setOpen = useCallback(
    (next) => {
      if (!isControlled) {
        setUncontrolledOpen(next);
      }
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange]
  );

  const getEnabledIndices = useCallback(() => {
    const indices = [];
    items.forEach((item, idx) => {
      if (!item.disabled) indices.push(idx);
    });
    return indices;
  }, [items]);

  const focusItemAt = useCallback((index) => {
    const el = itemRefs.current[index];
    if (el) el.focus();
  }, []);

  const closeMenu = useCallback(
    ({ restoreFocus = false } = {}) => {
      setOpen(false);
      if (restoreFocus) {
        window.requestAnimationFrame(() => {
          triggerRef.current?.focus();
        });
      }
    },
    [setOpen]
  );

  const openMenu = useCallback(
    (focusTarget = 'first') => {
      const enabled = getEnabledIndices();
      if (enabled.length === 0) return;
      initialFocusIndexRef.current =
        focusTarget === 'last' ? enabled[enabled.length - 1] : enabled[0];
      setOpen(true);
    },
    [getEnabledIndices, setOpen]
  );

  // Position popup relative to anchorPoint (context menu) or trigger button, clamped to viewport.
  useLayoutEffect(() => {
    if (!open) {
      setCoords((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }

    const menuEl = menuRef.current;
    const triggerEl = triggerRef.current;
    if (!menuEl) return;

    const menuRect = menuEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = VIEWPORT_PADDING;
    let top = VIEWPORT_PADDING;

    if (anchorPoint && typeof anchorPoint.x === 'number' && typeof anchorPoint.y === 'number') {
      left = anchorPoint.x;
      top = anchorPoint.y;
    } else if (triggerEl) {
      const rect = triggerEl.getBoundingClientRect();
      if (placement === 'right-start') {
        left = rect.right + 6;
        top = rect.top;
      } else if (placement === 'bottom-end') {
        left = rect.right - menuRect.width;
        top = rect.bottom + 6;
      } else {
        // bottom-start
        left = rect.left;
        top = rect.bottom + 6;
      }
    }

    if (left + menuRect.width > vw - VIEWPORT_PADDING) {
      left = Math.max(VIEWPORT_PADDING, vw - menuRect.width - VIEWPORT_PADDING);
    }
    if (left < VIEWPORT_PADDING) {
      left = VIEWPORT_PADDING;
    }
    if (top + menuRect.height > vh - VIEWPORT_PADDING) {
      if (!anchorPoint && triggerEl) {
        const rect = triggerEl.getBoundingClientRect();
        top = Math.max(VIEWPORT_PADDING, rect.top - menuRect.height - 6);
      } else {
        top = Math.max(VIEWPORT_PADDING, vh - menuRect.height - VIEWPORT_PADDING);
      }
    }
    if (top < VIEWPORT_PADDING) {
      top = VIEWPORT_PADDING;
    }

    setCoords({ left, top, ready: true });
  }, [open, anchorPoint, placement, items.length]);

  // Move focus into the menu once it is positioned and visible.
  useEffect(() => {
    if (!open) {
      hasFocusedOnOpenRef.current = false;
      return;
    }
    if (!coords.ready || hasFocusedOnOpenRef.current) return;
    const enabled = getEnabledIndices();
    if (enabled.length === 0) return;
    const targetIdx = enabled.includes(initialFocusIndexRef.current)
      ? initialFocusIndexRef.current
      : enabled[0];
    const el = itemRefs.current[targetIdx];
    if (el) {
      el.focus();
      hasFocusedOnOpenRef.current = true;
    }
  }, [open, coords.ready, getEnabledIndices]);

  // Dismiss on outside pointerdown/mousedown or viewport resize/scroll.
  useEffect(() => {
    if (!open) return undefined;

    const handleOutside = (event) => {
      const target = event.target;
      if (
        (menuRef.current && menuRef.current.contains(target)) ||
        (triggerRef.current && triggerRef.current.contains(target))
      ) {
        return;
      }
      closeMenu({ restoreFocus: false });
    };

    const handleViewportChange = () => {
      closeMenu({ restoreFocus: false });
    };

    document.addEventListener('mousedown', handleOutside, true);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside, true);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open, closeMenu]);

  const handleTriggerClick = (e) => {
    e.stopPropagation();
    if (open) {
      closeMenu({ restoreFocus: true });
    } else {
      openMenu('first');
    }
  };

  const handleTriggerKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      openMenu('first');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      openMenu('last');
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      closeMenu({ restoreFocus: true });
    }
  };

  const handleMenuKeyDown = (e) => {
    const enabled = getEnabledIndices();
    if (enabled.length === 0) return;

    const activeEl = document.activeElement;
    const currentItemIdx = itemRefs.current.findIndex((el) => el === activeEl);
    const currentEnabledPos = enabled.indexOf(currentItemIdx);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      const nextPos = currentEnabledPos < 0 ? 0 : (currentEnabledPos + 1) % enabled.length;
      focusItemAt(enabled[nextPos]);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      const prevPos =
        currentEnabledPos < 0
          ? enabled.length - 1
          : (currentEnabledPos - 1 + enabled.length) % enabled.length;
      focusItemAt(enabled[prevPos]);
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      focusItemAt(enabled[0]);
    } else if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      focusItemAt(enabled[enabled.length - 1]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu({ restoreFocus: true });
    } else if (e.key === 'Tab') {
      closeMenu({ restoreFocus: false });
    }
  };

  const handleItemSelect = (e, item) => {
    e.stopPropagation();
    if (item.disabled) return;
    closeMenu({ restoreFocus: false });
    item.onSelect?.();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`action-menu-trigger ${triggerClassName}`.trim()}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={triggerLabel}
        title={triggerLabel}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
      >
        {triggerContent || <MoreHorizontal size={14} aria-hidden="true" />}
      </button>

      {open &&
        createPortal(
          <>
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label={menuLabel || triggerLabel}
              className="action-menu-popup glass-card"
              style={{
                position: 'fixed',
                left: `${coords.left}px`,
                top: `${coords.top}px`,
                opacity: coords.ready ? 1 : 0,
              }}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={handleMenuKeyDown}
            >
              {items.map((item, idx) => (
                <button
                  key={item.id ?? item.label}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  disabled={item.disabled}
                  className={`action-menu-item${item.danger ? ' delete-item' : ''}`}
                  onClick={(e) => handleItemSelect(e, item)}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
            <style>{`
              .action-menu-popup {
                min-width: 118px;
                padding: 4px;
                border-radius: 10px;
                z-index: 1200;
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
                border: 1px solid rgba(255, 255, 255, 0.1);
                display: flex;
                flex-direction: column;
                gap: 2px;
                animation: fadeIn 0.15s ease;
              }

              .action-menu-item {
                display: flex;
                align-items: center;
                gap: 8px;
                background: none;
                border: none;
                color: rgba(255, 255, 255, 0.85);
                font-size: 12px;
                padding: 8px 12px;
                width: 100%;
                text-align: left;
                cursor: pointer;
                border-radius: 6px;
                transition: background 0.15s, color 0.15s;
              }

              .action-menu-item:hover,
              .action-menu-item:focus-visible {
                background: rgba(255, 255, 255, 0.12);
                color: #ffffff;
                outline: none;
              }

              .action-menu-item:focus-visible {
                box-shadow: inset 0 0 0 1.5px rgba(96, 165, 250, 0.9);
              }

              .action-menu-item.delete-item {
                color: #f87171;
              }

              .action-menu-item.delete-item:hover,
              .action-menu-item.delete-item:focus-visible {
                background: rgba(239, 68, 68, 0.18);
                color: #fca5a5;
              }
            `}</style>
          </>,
          document.body
        )}
    </>
  );
}
