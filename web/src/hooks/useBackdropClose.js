import { useRef } from 'react';

/**
 * Guard backdrop clicks so drag-selection from inside a dialog onto the overlay
 * (or dragging from the overlay into the dialog) never dismisses the modal.
 */
export function useBackdropClose(onClose, { stopPropagation = false, shouldIgnore } = {}) {
  const pressedOnBackdropRef = useRef(false);

  const onMouseDown = (e) => {
    if (stopPropagation) {
      e.stopPropagation();
    }
    pressedOnBackdropRef.current = e.target === e.currentTarget;
  };

  const onMouseUp = (e) => {
    if (stopPropagation) {
      e.stopPropagation();
    }
    if (e.target !== e.currentTarget) {
      pressedOnBackdropRef.current = false;
    }
  };

  const onClick = (e) => {
    if (stopPropagation) {
      e.stopPropagation();
    }
    const startedOnBackdrop = pressedOnBackdropRef.current;
    pressedOnBackdropRef.current = false;

    if (!startedOnBackdrop || e.target !== e.currentTarget) return;
    if (shouldIgnore?.(e)) return;
    onClose?.();
  };

  return { onMouseDown, onMouseUp, onClick };
}

export default useBackdropClose;
