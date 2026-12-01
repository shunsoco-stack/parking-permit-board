"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Message } from "./ui";

export function Modal({
  title,
  children,
  onClose,
  cancelFirst = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  cancelFirst?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    if (cancelFirst) dialog.querySelector<HTMLButtonElement>("[data-cancel]")?.focus();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [cancelFirst]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="dialog-content">
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export function ConfirmDialog({
  title,
  description,
  action,
  onClose,
  onConfirm,
}: {
  title: string;
  description: string;
  action: string;
  onClose: () => void;
  onConfirm: () => Promise<string>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  return (
    <Modal
      title={title}
      cancelFirst
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <p>{description}</p>
      <Message>{error}</Message>
      <div className="form-actions">
        <button
          type="button"
          className="button button-secondary"
          data-cancel
          onClick={onClose}
          disabled={busy}
        >
          キャンセル
        </button>
        <button
          type="button"
          className="button button-danger"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setError(await onConfirm());
            setBusy(false);
          }}
        >
          {action}
        </button>
      </div>
    </Modal>
  );
}
