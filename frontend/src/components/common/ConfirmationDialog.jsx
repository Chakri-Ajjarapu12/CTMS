import { useEffect } from 'react';
import { X } from 'lucide-react';
import Button from '../ui/Button';
import './ConfirmationDialog.css';

export function ConfirmationDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  confirmVariant = 'primary',
  isProcessing = false,
  onConfirm,
  onCancel,
  children,
}) {
  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !isProcessing) {
        onCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, isProcessing, onCancel]);

  if (!open) return null;

  return (
    <div
      className="ctms-dialog-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isProcessing) {
          onCancel();
        }
      }}
    >
      <div
        className="ctms-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ctms-dialog-title"
        aria-describedby="ctms-dialog-desc"
      >
        <div className="ctms-dialog__header">
          <h2 id="ctms-dialog-title" className="ctms-dialog__title">
            {title}
          </h2>
          <button
            type="button"
            className="ctms-dialog__close"
            onClick={onCancel}
            disabled={isProcessing}
            aria-label="Close confirmation dialog"
          >
            <X size={18} />
          </button>
        </div>

        <p id="ctms-dialog-desc" className="ctms-dialog__message">
          {message}
        </p>
        {children}

        <div className="ctms-dialog__actions">
          <Button variant="outline" size="sm" onClick={onCancel} disabled={isProcessing}>
            {cancelLabel}
          </Button>
          <Button
            variant={confirmVariant}
            size="sm"
            onClick={onConfirm}
            disabled={isProcessing}
          >
            {isProcessing ? 'Processing...' : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default ConfirmationDialog;
