import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import useDialogFocusTrap from '../hooks/useDialogFocusTrap';
import useBackdropClose from '../hooks/useBackdropClose';

/**
 * Shared accessible modal dialog primitive.
 * Portals to document.body, manages dialog ARIA semantics (role, aria-modal,
 * aria-labelledby / aria-label, aria-describedby), guards backdrop clicks via
 * useBackdropClose, and delegates focus trapping, Escape dismissal, background
 * inert isolation, and focus restoration to useDialogFocusTrap.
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
  overlayStopPropagation = false,
  shouldIgnoreOverlayClick,
  onOverlayClick,
  onOverlayMouseDown,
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

  const backdropProps = useBackdropClose(onClose, {
    stopPropagation: overlayStopPropagation,
    shouldIgnore: shouldIgnoreOverlayClick,
  });

  if (!isOpen || typeof document === 'undefined') return null;

  const useGuardedClick = closeOnOverlayClick && overlayClickMode === 'click' && !onOverlayClick;

  const handleOverlayClick = (event) => {
    if (onOverlayClick) {
      onOverlayClick(event);
      return;
    }
    if (useGuardedClick) {
      backdropProps.onClick(event);
    }
  };

  const handleOverlayMouseDown = (event) => {
    if (onOverlayMouseDown) {
      onOverlayMouseDown(event);
      return;
    }
    if (useGuardedClick) {
      backdropProps.onMouseDown(event);
      return;
    }
    if (
      closeOnOverlayClick &&
      overlayClickMode === 'mousedown' &&
      event.target === event.currentTarget
    ) {
      onClose?.();
    }
  };

  const handleOverlayMouseUp = (event) => {
    if (useGuardedClick) {
      backdropProps.onMouseUp(event);
    }
  };

  return createPortal(
    <div
      ref={layerRef}
      className={overlayClassName}
      style={overlayStyle}
      onClick={handleOverlayClick}
      onMouseDown={handleOverlayMouseDown}
      onMouseUp={handleOverlayMouseUp}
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
