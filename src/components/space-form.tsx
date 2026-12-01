"use client";

import { useState, type FormEvent } from "react";
import { saveSpace } from "@/lib/spaces";
import type { Space } from "@/lib/types";
import { useBoard } from "./board-provider";
import { Message } from "./ui";

export function SpaceForm({
  space,
  onCancel,
  onSaved,
}: {
  space?: Space;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { change } = useBoard();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const text = (key: string) => String(fields.get(key) ?? "");
    const id = space?.id ?? crypto.randomUUID();
    setBusy(true);
    const issue = await change(
      (latest) =>
        saveSpace(
          latest,
          {
            code: text("code"),
            area: text("area"),
            notes: text("notes"),
            disabled: fields.has("disabled"),
          },
          id,
        ),
      space ? { kind: "space", value: space } : undefined,
    );
    setBusy(false);
    setError(issue);
    if (!issue) onSaved();
  }

  return (
    <form onSubmit={submit} className="space-form">
      <fieldset disabled={busy} className="form-grid" aria-label="区画の情報">
        <label className="field">
          区画番号
          <input
            name="code"
            required
            maxLength={24}
            defaultValue={space?.code}
            placeholder="例　A-01"
          />
        </label>
        <label className="field">
          エリア
          <input
            name="area"
            required
            maxLength={40}
            defaultValue={space?.area}
            placeholder="例　来客用"
          />
        </label>
        <label className="field form-span">
          備考
          <textarea name="notes" rows={3} maxLength={200} defaultValue={space?.notes} />
        </label>
        <label className="check-field form-span">
          <input type="checkbox" name="disabled" defaultChecked={space?.disabled} />
          この区画を利用停止にする
        </label>
      </fieldset>
      <Message>{error}</Message>
      <div className="form-actions">
        <button
          type="button"
          className="button button-secondary"
          onClick={onCancel}
          disabled={busy}
        >
          キャンセル
        </button>
        <button type="submit" className="button button-primary" disabled={busy}>
          {busy ? "保存中…" : "区画を保存"}
        </button>
      </div>
    </form>
  );
}
