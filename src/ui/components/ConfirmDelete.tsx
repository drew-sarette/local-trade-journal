/**
 * A "Delete …" button that opens a confirmation card: what will be deleted (children), the
 * delete button and Cancel. Used for deleting a trade and a day.
 */
import { useState, type ReactNode } from 'react';

interface Props {
  /** The button that opens the card, e.g. "Delete trade…". */
  label: string;
  /** The delete button in the card. */
  confirmLabel: string;
  /** Runs before the card opens, e.g. to look up what else would be deleted. */
  onOpen?: () => Promise<void>;
  /** Deletes. A thrown error is shown in the card, which stays open. */
  onConfirm: () => Promise<void>;
  /** After Cancel or a delete, e.g. to reset options shown in the card. */
  onClose?: () => void;
  children: ReactNode;
}

export default function ConfirmDelete({ label, confirmLabel, onOpen, onConfirm, onClose, children }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setOpen(false);
    setError(null);
    onClose?.();
  }

  async function run(action: () => Promise<void>, after: () => void) {
    setBusy(true);
    setError(null);
    try {
      await action();
      after();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="danger" disabled={busy} onClick={() => void run(onOpen ?? (async () => {}), () => setOpen(true))}>
        {label}
      </button>
    );
  }
  return (
    <section className="card danger-zone stack-tight">
      {children}
      <div className="row">
        <button type="button" className="danger" disabled={busy} onClick={() => void run(onConfirm, close)}>
          {busy ? 'Deleting…' : confirmLabel}
        </button>
        <button type="button" className="link" disabled={busy} onClick={close}>
          Cancel
        </button>
      </div>
      {error && <p className="small loss">{error}</p>}
    </section>
  );
}
