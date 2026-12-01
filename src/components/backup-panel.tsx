"use client";

import { useId, useState, type ChangeEvent } from "react";
import { backupFilename, parseBackup, serializeBackup } from "@/lib/backup";
import { downloadFile } from "@/lib/download";
import { createSeed } from "@/lib/seed";
import type { BoardSnapshot } from "@/lib/storage";
import type { BoardData } from "@/lib/types";
import { useBoard } from "./board-provider";
import { ConfirmDialog } from "./dialog";
import { Message, PageHeading } from "./ui";

type Replacement =
  | { kind: "import"; data: BoardData; filename: string; expected: BoardSnapshot }
  | { kind: "reset"; expected: BoardSnapshot };

export function BackupPanel() {
  const { now, snapshot, replace } = useBoard();
  const [replacement, setReplacement] = useState<Replacement | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const inputId = useId();
  const writable = snapshot !== null && snapshot.kind !== "unavailable";
  const downloadable = now !== null && snapshot?.kind === "ready";

  async function load(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const [file] = input.files ?? [];
    input.value = "";
    if (!file || !snapshot) return;

    setError("");
    setNotice("");
    setReading(true);
    try {
      const parsed = parseBackup(await file.text(), Date.now());
      if (parsed.ok) {
        setReplacement({
          kind: "import",
          data: parsed.value,
          filename: file.name,
          expected: snapshot,
        });
      } else {
        setError(parsed.error);
      }
    } catch {
      setError("ファイルを読み込めませんでした。JSON ファイルを選び直してください。");
    } finally {
      setReading(false);
    }
  }

  async function confirm(pending: Replacement) {
    const data = pending.kind === "import" ? pending.data : createSeed(Date.now());
    const issue = await replace(data, pending.expected);
    if (!issue) {
      setReplacement(null);
      setError("");
      setNotice(
        pending.kind === "import"
          ? "バックアップを読み込みました。"
          : "既定のデモデータに戻しました。",
      );
    }
    return issue;
  }

  return (
    <>
      <PageHeading title="バックアップ" description="駐車許可と区画のデータを保存・復元します。" />
      <Message tone="success">{notice}</Message>
      <Message>{error}</Message>
      <div className="backup-grid">
        <section className="panel backup-card">
          <h2>JSONバックアップ</h2>
          <p>すべての区画と許可をひとつのファイルに保存できます。</p>
          <div className="form-actions">
            <button
              type="button"
              className="button button-primary"
              disabled={!downloadable}
              onClick={() => {
                if (downloadable) {
                  downloadFile(
                    serializeBackup(snapshot.data),
                    backupFilename(now),
                    "application/json;charset=utf-8",
                  );
                }
              }}
            >
              バックアップを書き出す（JSON）
            </button>
            <div className="file-button-wrap">
              <input
                className="visually-hidden backup-input"
                type="file"
                accept=".json,application/json"
                id={inputId}
                disabled={!writable || reading}
                onChange={load}
              />
              <label className="button button-secondary" htmlFor={inputId}>
                バックアップを読み込む（JSON）
              </label>
            </div>
          </div>
          {reading && <p role="status">ファイルを確認しています…</p>}
          {snapshot?.kind === "corrupt" && (
            <button
              type="button"
              className="button button-secondary"
              onClick={() =>
                downloadFile(
                  snapshot.raw,
                  "parking-permit-board-recovery.txt",
                  "text/plain;charset=utf-8",
                )
              }
            >
              保存データの原文を書き出す
            </button>
          )}
        </section>
        <section className="panel backup-card backup-restore">
          <h2>既定データへの復元</h2>
          <p>現在の区画と許可を、今の日本時間で生成したデモデータに置き換えます。</p>
          <button
            type="button"
            className="button button-quiet-danger"
            disabled={!writable || reading}
            onClick={() => {
              if (snapshot) {
                setError("");
                setReplacement({ kind: "reset", expected: snapshot });
              }
            }}
          >
            既定データに戻す
          </button>
        </section>
      </div>
      {replacement && (
        <ConfirmDialog
          title={
            replacement.kind === "import"
              ? "バックアップを読み込みますか？"
              : "既定データに戻しますか？"
          }
          description={
            replacement.kind === "import"
              ? `${replacement.filename} の内容で現在の区画と許可を置き換えます。`
              : "現在の区画と許可を、既定のデモデータに置き換えます。"
          }
          action={replacement.kind === "import" ? "読み込む" : "既定データに戻す"}
          onClose={() => setReplacement(null)}
          onConfirm={() => confirm(replacement)}
        />
      )}
    </>
  );
}
