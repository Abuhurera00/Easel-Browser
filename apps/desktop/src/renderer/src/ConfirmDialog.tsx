import { useEffect, useRef, type ReactNode } from 'react';

export interface ConfirmRequest {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  /** Destructive actions get the red button. */
  danger?: boolean;
  onConfirm(): void;
}

interface ConfirmDialogProps {
  request: ConfirmRequest;
  onClose(): void;
}

/**
 * The app's own confirmation dialog, in place of the system message box. Escape or a click
 * outside cancels; Enter confirms. Focus starts on Cancel, so a stray Enter never destroys.
 */
export function ConfirmDialog({ request, onClose }: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  const confirm = () => {
    onClose();
    request.onConfirm();
  };

  return (
    <div
      className="dialog-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        aria-describedby="dialog-body"
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
          } else if (event.key === 'Tab') {
            // Keep focus on the two buttons.
            event.preventDefault();
            const next =
              document.activeElement === cancelRef.current ? confirmRef.current : cancelRef.current;
            next?.focus();
          }
        }}
      >
        <h2 id="dialog-title" className="dialog__title">
          {request.title}
        </h2>
        <div id="dialog-body" className="dialog__body">
          {request.body}
        </div>
        <div className="dialog__actions">
          <button ref={cancelRef} type="button" className="dialog__button" onClick={onClose}>
            Cancel
          </button>
          <button
            ref={confirmRef}
            type="button"
            className={
              request.danger
                ? 'dialog__button dialog__button--danger'
                : 'dialog__button dialog__button--primary'
            }
            onClick={confirm}
          >
            {request.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
