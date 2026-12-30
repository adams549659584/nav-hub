import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import useDialogFocusTrap from '../hooks/useDialogFocusTrap';
import useBackdropClose from '../hooks/useBackdropClose';

/**
 * Shared accessible modal dialog primitive.
 * Portals to document.body, manages dialog ARIA semantics (role, aria-modal,
 * aria-labelledby / aria-label, aria-describedby), guards click-mode backdrop
 * dismissal with useBackdropClose, and delegates focus trapping, Escape dismissal,
 * background inert isolation, and focus restoration to useDialogFocusTrap.
 */
export default function ModalDialog({
  isOpen,
  onClose,
  role = 'dialog',
  ariaLabel,
  titleId,
  descriptionId,
  hasDescription = false,
  overlayClassName = 'modal-overlay',
  overlayStyle,
  contentClassName = 'modal-content glass-card',
  contentStyle,
  closeOnOverlayClick = true,
  overlayClickMode = 'click',
  shouldIgnoreOverlayClose,
  stopOverlayPropagation = false,
  onOverlayClick,
  onOverlayMouseDown,
  onOverlayMouseUp,
  onContentKeyDown,
  closeOnEscape = true,
  restoreFocus = true,
  initialFocusRef,
  overlayChildren,
  children,
}) {
  const generatedTitleId = useId();
  const generatedDescriptionId = useId();
  const layerRef = useRef(null);
  const dialogRef = useRef(null);

  const resolvedTitleId = titleId || (ariaLabel ? undefined : generatedTitleId);
  const resolvedDescriptionId =
    descriptionId || (hasDescription ? generatedDescriptionId : undefined);

  useDialogFocusTrap({
    isOpen,
    containerRef: dialogRef,
    layerRef,
    onClose,
    initialFocusRef,
    closeOnEscape,
    restoreFocus,
  });

  const backdropClose = useBackdropClose(onClose, {
    stopPropagation: stopOverlayPropagation,
    shouldIgnore: shouldIgnoreOverlayClose,
  });

  if (!isOpen || typeof document === 'undefined') return null;

  const handleOverlayMouseDown = (event) => {
    if (onOverlayMouseDown) {
      onOverlayMouseDown(event);
      return;
    }
    if (closeOnOverlayClick && overlayClickMode === 'mousedown') {
      if (stopOverlayPropagation) {
        event.stopPropagation();
      }
      if (event.target === event.currentTarget && !shouldIgnoreOverlayClose?.(event)) {
        onClose?.();
      }
      return;
    }
    if (closeOnOverlayClick && overlayClickMode === 'click') {
      backdropClose.onMouseDown(event);
      return;
    }
    if (stopOverlayPropagation) {
      event.stopPropagation();
    }
  };

  const handleOverlayMouseUp = (event) => {
    if (onOverlayMouseUp) {
      onOverlayMouseUp(event);
      return;
    }
    if (closeOnOverlayClick && overlayClickMode === 'click') {
      backdropClose.onMouseUp(event);
      return;
    }
    if (stopOverlayPropagation) {
      event.stopPropagation();
    }
  };

  const handleOverlayClick = (event) => {
    if (onOverlayClick) {
      onOverlayClick(event);
      return;
    }
    if (closeOnOverlayClick && overlayClickMode === 'click') {
      backdropClose.onClick(event);
      return;
    }
    if (stopOverlayPropagation) {
      event.stopPropagation();
    }
  };

  return createPortal(
    <div
      ref={layerRef}
      className={overlayClassName}
      style={overlayStyle}
      onMouseDown={handleOverlayMouseDown}
      onMouseUp={handleOverlayMouseUp}
      onClick={handleOverlayClick}
    >
      <div
        ref={dialogRef}
        role={role}
        aria-modal="true"
        aria-labelledby={resolvedTitleId}
        aria-label={ariaLabel || undefined}
        aria-describedby={resolvedDescriptionId}
        tabIndex={-1}
        className={contentClassName}
        style={contentStyle}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={onContentKeyDown}
      >
        {typeof children === 'function'
          ? children({
              titleId: resolvedTitleId,
              descriptionId: resolvedDescriptionId,
            })
          : children}
      </div>
      {overlayChildren}
    </div>,
    document.body
  );
}
