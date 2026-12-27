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
 * A modal question with one way forward and one way back. A native <dialog>: it keeps focus
 * inside, and focus goes back to the button that opened it. Escape and the cancel button both call
 * onCancel, except while the request is on its way: then its outcome is worth waiting for.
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
  // A page can hold several dialogs; each needs its own title id.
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
      className="card m-auto w-[min(32rem,calc(100vw-2rem))] p-0 text-ink backdrop:bg-on-ground/60 dark:backdrop:bg-black/60"
    >
      <h2 id={titleId} className="px-6 pt-6 text-heading">
        {title}
      </h2>
      <div className="space-y-3 px-6 pt-3 pb-6">{children}</div>
      {error ? (
        <p role="alert" className="notice mx-6 mb-5" data-tone="error">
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
