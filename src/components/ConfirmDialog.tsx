import { useEffect, useId, useRef, type ReactNode } from 'react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  busy?: boolean;
  /** Shown while busy, in place of the confirm label: "Deleting…". */
  busyLabel?: string;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * A modal question with one way forward and one way back, as ConfirmDialog in the panel. A native
 * <dialog>: it keeps focus inside, Escape closes it, and focus goes back to the button that
 * opened it. Escape and the cancel button both call onCancel. Under the lamp (dark mode) the page
 * behind dims with the dark desk: graphite is light there and would fog it instead.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'primary',
  busy,
  busyLabel,
  error,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      aria-labelledby={titleId}
      className="sheet m-auto w-[min(32rem,calc(100vw-2rem))] p-0 text-graphite backdrop:bg-graphite/40 dark:backdrop:bg-desk/80"
    >
      <div className="border-b-2 border-rule px-6 py-4">
        <h2 id={titleId} className="text-2xl">
          {title}
        </h2>
      </div>
      <div className="space-y-3 px-6 py-5 text-graphite-soft">{children}</div>
      {error ? (
        <p role="alert" className="notice mx-6 mb-4" data-tone="error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-3 px-6 pb-6">
        <button type="button" className="btn btn-quiet" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}`}
          onClick={onConfirm}
          disabled={busy}
        >
          {busy && busyLabel ? busyLabel : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
