import { useEffect, useLayoutEffect, useRef } from 'react';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
  'audio[controls]',
  'video[controls]',
  'summary',
].join(', ');

/** Module-level LIFO stack of currently open dialog layers */
const dialogStack = [];

/** Elements currently marked inert/aria-hidden by the dialog stack */
const managedInertElements = new Map();

let nextDialogId = 1;

function isTopDialog(id) {
  return dialogStack.length > 0 && dialogStack[dialogStack.length - 1].id === id;
}

function isElementVisible(el) {
  if (!el || el.hidden || el.closest('[hidden], [inert]')) return false;
  const style = window.getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  if (el.getClientRects().length === 0) return false;
  return true;
}

export function getFocusableElements(container) {
  if (!container) return [];
  const nodes = container.querySelectorAll(FOCUSABLE_SELECTOR);
  const result = [];
  for (let i = 0; i < nodes.length; i += 1) {
    const el = nodes[i];
    if (el.tabIndex < 0) continue;
    if (el.hasAttribute('disabled')) continue;
    if (el.hasAttribute('data-focus-guard')) continue;
    if (!isElementVisible(el)) continue;
    result.push(el);
  }
  return result;
}

function setElementInert(el, makeInert) {
  if (!el) return;
  if (makeInert) {
    if (!managedInertElements.has(el)) {
      managedInertElements.set(el, {
        hadInert: Boolean(el.inert) || el.hasAttribute('inert'),
        prevAriaHidden: el.getAttribute('aria-hidden'),
      });
    }
    el.inert = true;
    el.setAttribute('inert', '');
    el.setAttribute('aria-hidden', 'true');
  } else if (managedInertElements.has(el)) {
    const saved = managedInertElements.get(el);
    el.inert = saved.hadInert;
    if (!saved.hadInert) {
      el.removeAttribute('inert');
    }
    if (saved.prevAriaHidden === null) {
      el.removeAttribute('aria-hidden');
    } else {
      el.setAttribute('aria-hidden', saved.prevAriaHidden);
    }
    managedInertElements.delete(el);
  }
}

function syncInertState() {
  if (typeof document === 'undefined') return;

  const targetInertSet = new Set();

  if (dialogStack.length > 0) {
    const topEntry = dialogStack[dialogStack.length - 1];
    const topEl = topEntry.layerRef?.current || topEntry.containerRef?.current || null;
    const rootEl = document.getElementById('root');

    if (rootEl && (!topEl || !rootEl.contains(topEl))) {
      targetInertSet.add(rootEl);
    }

    for (let i = 0; i < dialogStack.length - 1; i += 1) {
      const lowerEntry = dialogStack[i];
      const lowerEl = lowerEntry.layerRef?.current || lowerEntry.containerRef?.current || null;
      if (lowerEl && (!topEl || !lowerEl.contains(topEl))) {
        targetInertSet.add(lowerEl);
      }
    }
  }

  // Restore elements that should no longer be inert
  for (const el of Array.from(managedInertElements.keys())) {
    if (!targetInertSet.has(el)) {
      setElementInert(el, false);
    }
  }

  // Apply inert to newly covered elements
  for (const el of targetInertSet) {
    setElementInert(el, true);
  }
}

function focusElementSafely(el) {
  if (!el || typeof el.focus !== 'function') return false;
  try {
    el.focus({ preventScroll: true });
    return true;
  } catch {
    try {
      el.focus();
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Accessible dialog focus-trap hook with LIFO modal stack management,
 * Tab/Shift+Tab wrapping, topmost-only Escape dismissal, native `inert`
 * (with `aria-hidden="true"` fallback), and focus restoration on close.
 */
export default function useDialogFocusTrap({
  isOpen,
  containerRef,
  layerRef,
  onClose,
  initialFocusRef,
  closeOnEscape = true,
  restoreFocus = true,
}) {
  const onCloseRef = useRef(onClose);
  const closeOnEscapeRef = useRef(closeOnEscape);
  const restoreFocusRef = useRef(restoreFocus);
  const initialFocusRefRef = useRef(initialFocusRef);
  const wasOpenRef = useRef(false);
  const triggerElementRef = useRef(null);

  if (isOpen && !wasOpenRef.current && typeof document !== 'undefined') {
    const active = document.activeElement;
    triggerElementRef.current = active instanceof HTMLElement ? active : null;
  }
  wasOpenRef.current = Boolean(isOpen);

  useIsomorphicLayoutEffect(() => {
    onCloseRef.current = onClose;
    closeOnEscapeRef.current = closeOnEscape;
    restoreFocusRef.current = restoreFocus;
    initialFocusRefRef.current = initialFocusRef;
  });

  useIsomorphicLayoutEffect(() => {
    if (!isOpen || typeof document === 'undefined') return undefined;

    const id = nextDialogId++;
    const container = containerRef.current;
    let previousActiveElement = triggerElementRef.current;
    if (
      (!previousActiveElement || (container && container.contains(previousActiveElement))) &&
      document.activeElement instanceof HTMLElement &&
      (!container || !container.contains(document.activeElement))
    ) {
      previousActiveElement = document.activeElement;
    }

    const entry = {
      id,
      containerRef,
      layerRef: layerRef || containerRef,
      previousActiveElement,
    };

    dialogStack.push(entry);
    syncInertState();

    // Move initial focus inside the dialog
    if (container) {
      const explicitTarget = initialFocusRefRef.current?.current;
      if (explicitTarget && container.contains(explicitTarget) && isElementVisible(explicitTarget)) {
        focusElementSafely(explicitTarget);
      } else if (
        document.activeElement instanceof HTMLElement &&
        container.contains(document.activeElement)
      ) {
        // An autoFocus descendant already received focus during commit
      } else {
        const autoFocusTarget = container.querySelector('[autofocus], [data-autofocus]');
        if (autoFocusTarget instanceof HTMLElement && isElementVisible(autoFocusTarget)) {
          focusElementSafely(autoFocusTarget);
        } else {
          const focusables = getFocusableElements(container);
          if (focusables.length > 0) {
            focusElementSafely(focusables[0]);
          } else {
            focusElementSafely(container);
          }
        }
      }
    }

    const handleKeyDown = (event) => {
      if (!isTopDialog(id)) return;

      if (event.key === 'Escape') {
        if (event.isComposing || event.keyCode === 229) return;
        if (!closeOnEscapeRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current?.();
        return;
      }

      if (event.key === 'Tab') {
        const activeContainer = containerRef.current;
        if (!activeContainer) return;

        const focusables = getFocusableElements(activeContainer);
        if (focusables.length === 0) {
          event.preventDefault();
          focusElementSafely(activeContainer);
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (!activeContainer.contains(active)) {
          event.preventDefault();
          focusElementSafely(event.shiftKey ? last : first);
          return;
        }

        if (event.shiftKey) {
          if (active === first || active === activeContainer) {
            event.preventDefault();
            focusElementSafely(last);
          }
        } else if (active === last) {
          event.preventDefault();
          focusElementSafely(first);
        }
      }
    };

    const handleFocusIn = (event) => {
      if (!isTopDialog(id)) return;
      const activeContainer = containerRef.current;
      if (!activeContainer) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (activeContainer.contains(target)) return;
      // Allow a newly mounting nested dialog to claim focus before its layout effect runs
      if (target instanceof Element && target.closest('[role="dialog"], [role="alertdialog"]')) {
        return;
      }

      const focusables = getFocusableElements(activeContainer);
      focusElementSafely(focusables[0] || activeContainer);
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('focusin', handleFocusIn);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', handleFocusIn);

      const wasTop = isTopDialog(id);
      const index = dialogStack.findIndex((item) => item.id === id);
      if (index !== -1) {
        dialogStack.splice(index, 1);
      }

      // Restore inert state BEFORE restoring focus so the previous trigger is focusable
      syncInertState();

      if (
        wasTop &&
        restoreFocusRef.current &&
        previousActiveElement &&
        previousActiveElement.isConnected
      ) {
        focusElementSafely(previousActiveElement);
      }
    };
  }, [isOpen, containerRef, layerRef]);
}
