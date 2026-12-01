"use client";

import { useState, type FormEvent } from "react";
import { jstDate, jstTime, parseJst } from "@/lib/dates";
import { savePermit } from "@/lib/permits";
import type { Permit, Space } from "@/lib/types";
import { useBoard } from "./board-provider";
import { Message, RouteLink } from "./ui";

export function PermitForm({
  spaces,
  now,
  permit,
  onCancel,
  onSaved,
}: {
  spaces: Space[];
  now: number;
  permit?: Permit;
  onCancel?: () => void;
  onSaved: (id: string) => void;
}) {
  const { change } = useBoard();
  const [initial] = useState(() => {
    const nextMinute = Math.ceil(now / 60_000) * 60_000;
    const startAt = permit?.startAt ?? nextMinute;
    const endAt = permit?.endAt ?? nextMinute + 60 * 60_000;
    return {
      startDate: jstDate(startAt),
      startTime: jstTime(startAt),
      endDate: jstDate(endAt),
      endTime: jstTime(endAt),
    };
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const options = spaces.filter((space) => !space.disabled || permit?.spaceId === space.id);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const text = (key: string) => String(values.get(key) ?? "");
    const startAt = parseJst(text("startDate"), text("startTime"));
    const endAt = parseJst(text("endDate"), text("endTime"));
    if (startAt === null || endAt === null) {
      setError("利用開始・終了の有効な日付と時刻を入力してください。");
      return;
    }
    if (endAt <= startAt) {
      setError("利用終了には利用開始より後の日時を入力してください。");
      return;
    }

    const id = permit?.id ?? crypto.randomUUID();
    setBusy(true);
    const issue = await change(
      (latest) =>
        savePermit(
          latest,
          {
            plate: text("plate"),
            visitor: text("visitor"),
            kind: text("kind") === "vendor" ? "vendor" : "visitor",
            host: text("host"),
            purpose: text("purpose"),
            startAt,
            endAt,
            spaceId: text("spaceId"),
          },
          id,
        ),
      permit ? { kind: "permit", value: permit } : undefined,
    );
    setBusy(false);
    setError(issue);
    if (!issue) onSaved(id);
  }

  return (
    <form className="permit-form" onSubmit={submit}>
      <fieldset disabled={busy} className="form-section">
        <legend>利用区画と日時</legend>
        <p className="form-hint">開始・終了は日本時間で入力してください。</p>
        <div className="form-grid">
          <label className="field form-span">
            区画
            <select name="spaceId" required defaultValue={permit?.spaceId ?? ""}>
              <option value="" disabled>
                区画を選択
              </option>
              {options.map((space) => (
                <option key={space.id} value={space.id}>
                  {space.code} · {space.area}
                  {space.disabled ? "（利用停止）" : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            開始日 <input type="date" name="startDate" required defaultValue={initial.startDate} />
          </label>
          <label className="field">
            開始時刻{" "}
            <input type="time" name="startTime" required defaultValue={initial.startTime} />
          </label>
          <label className="field">
            終了日 <input type="date" name="endDate" required defaultValue={initial.endDate} />
          </label>
          <label className="field">
            終了時刻 <input type="time" name="endTime" required defaultValue={initial.endTime} />
          </label>
        </div>
      </fieldset>
      <fieldset disabled={busy} className="form-section">
        <legend>車両と来訪者</legend>
        <p className="form-hint">デモでは架空の車両番号と仮名を入力してください。</p>
        <div className="form-grid">
          <label className="field">
            車両番号{" "}
            <input
              name="plate"
              required
              maxLength={32}
              placeholder="例　港南 500 さ 12-34"
              defaultValue={permit?.plate}
            />
          </label>
          <label className="field">
            種別
            <select name="kind" defaultValue={permit?.kind ?? "visitor"}>
              <option value="visitor">来客</option>
              <option value="vendor">業者</option>
            </select>
          </label>
          <label className="field">
            来訪者{" "}
            <input
              name="visitor"
              required
              maxLength={60}
              placeholder="例　お客様A"
              defaultValue={permit?.visitor}
            />
          </label>
          <label className="field">
            担当者{" "}
            <input
              name="host"
              required
              maxLength={60}
              placeholder="例　総務担当"
              defaultValue={permit?.host}
            />
          </label>
          <label className="field form-span">
            目的{" "}
            <textarea
              name="purpose"
              required
              maxLength={200}
              rows={3}
              placeholder="例　事前打ち合わせ"
              defaultValue={permit?.purpose}
            />
          </label>
        </div>
      </fieldset>
      <Message>{error}</Message>
      <div className="form-actions">
        {onCancel ? (
          <button
            className="button button-secondary"
            type="button"
            onClick={onCancel}
            disabled={busy}
          >
            キャンセル
          </button>
        ) : (
          <RouteLink className="button button-secondary" href="/permits">
            許可一覧に戻る
          </RouteLink>
        )}
        <button className="button button-primary" type="submit" disabled={busy || !options.length}>
          {busy ? "保存中…" : permit ? "変更を保存" : "許可を発行"}
        </button>
      </div>
    </form>
  );
}
