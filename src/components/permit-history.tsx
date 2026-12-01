"use client";

import { useEffect, useState } from "react";
import { permitsCsv, permitsCsvFilename } from "@/lib/csv";
import { formatJst } from "@/lib/dates";
import { downloadFile } from "@/lib/download";
import { filterPermits, getPermitStatus, transitionPermit } from "@/lib/permits";
import type { BoardData, Permit, PermitFilters } from "@/lib/types";
import { useBoard } from "./board-provider";
import { ConfirmDialog, Modal } from "./dialog";
import { PermitForm } from "./permit-form";
import {
  Empty,
  Loading,
  Message,
  PageHeading,
  RouteLink,
  Status,
  kindLabels,
  statusLabels,
} from "./ui";

type PermitAction = "enter" | "exit" | "cancel";

export function PermitHistory() {
  const { snapshot, now } = useBoard();
  return (
    <>
      <PageHeading title="許可一覧" description="駐車許可の履歴と入出場の記録を確認します。">
        <RouteLink className="button button-primary" href="/permits/new">
          ＋ 新規許可
        </RouteLink>
      </PageHeading>
      {snapshot?.kind === "ready" && now !== null ? (
        <History data={snapshot.data} now={now} />
      ) : (
        <div className="panel">
          <Loading ready={snapshot !== null} />
        </div>
      )}
    </>
  );
}

function History({ data, now }: { data: BoardData; now: number }) {
  const { change } = useBoard();
  const [filters, setFilters] = useState<PermitFilters>({});
  const [editing, setEditing] = useState<Permit | null>(null);
  const [canceling, setCanceling] = useState<Permit | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const permits = filterPermits(data.permits, filters, now);
  const spaceOptions = new Map(data.spaces.map(({ id, code }) => [id, code]));
  data.permits.forEach(({ spaceId, spaceCode }) => {
    if (!spaceOptions.has(spaceId)) spaceOptions.set(spaceId, spaceCode);
  });

  useEffect(() => {
    if (!window.location.hash.startsWith("#permit-")) return;
    const frame = window.requestAnimationFrame(() => {
      try {
        document
          .getElementById(decodeURIComponent(window.location.hash.slice(1)))
          ?.scrollIntoView({ block: "nearest" });
      } catch {
        // Ignore malformed fragments.
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  function updateFilter<K extends keyof PermitFilters>(key: K, value: PermitFilters[K]) {
    setFilters((previous) => ({ ...previous, [key]: value }));
  }

  async function transition(permit: Permit, action: PermitAction) {
    setBusy(true);
    setNotice("");
    setError("");
    const issue = await change(
      (latest) => transitionPermit(latest, permit.id, action, Date.now()),
      { kind: "permit", value: permit },
    );
    setBusy(false);
    if (!issue) {
      setNotice(
        {
          enter: "入場を記録しました。",
          exit: "出場を記録しました。",
          cancel: "許可を取り消しました。",
        }[action],
      );
      setCanceling(null);
    }
    return issue;
  }

  return (
    <>
      <section className="panel filter-panel" aria-label="履歴の絞り込み">
        <div className="history-filters">
          <label className="field">
            日付{" "}
            <input
              type="date"
              value={filters.date ?? ""}
              onChange={(event) => updateFilter("date", event.target.value)}
            />
          </label>
          <label className="field">
            種別
            <select
              value={filters.kind ?? ""}
              onChange={(event) =>
                updateFilter("kind", event.target.value as PermitFilters["kind"])
              }
            >
              <option value="">すべて</option>
              {Object.entries(kindLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            区画
            <select
              value={filters.spaceId ?? ""}
              onChange={(event) => updateFilter("spaceId", event.target.value)}
            >
              <option value="">すべて</option>
              {[...spaceOptions].map(([id, code]) => (
                <option key={id} value={id}>
                  {code}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            車両番号{" "}
            <input
              type="search"
              value={filters.plate ?? ""}
              placeholder="番号の一部で検索"
              onChange={(event) => updateFilter("plate", event.target.value)}
            />
          </label>
          <label className="field">
            状態
            <select
              value={filters.status ?? ""}
              onChange={(event) =>
                updateFilter("status", event.target.value as PermitFilters["status"])
              }
            >
              <option value="">すべて</option>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="filter-footer">
          <p aria-live="polite">{permits.length} 件</p>
          <div className="action-group">
            <button
              type="button"
              className="button button-secondary"
              onClick={() => setFilters({})}
            >
              条件をクリア
            </button>
            <button
              type="button"
              className="button button-secondary"
              disabled={!permits.length}
              onClick={() => {
                const rows = permits.map((permit) => ({
                  ...permit,
                  spaceCode: spaceOptions.get(permit.spaceId) ?? permit.spaceCode,
                }));
                downloadFile(
                  permitsCsv(rows, now),
                  permitsCsvFilename(now),
                  "text/csv;charset=utf-8",
                );
              }}
            >
              CSVを出力
            </button>
          </div>
        </div>
      </section>
      <Message tone="success">{notice}</Message>
      <Message>{error}</Message>
      <section className="panel list-panel" aria-label="許可の履歴">
        {permits.length ? (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="許可一覧表">
            <table className="history-table">
              <thead>
                <tr>
                  <th scope="col">区画・車両</th>
                  <th scope="col">来訪者・担当者</th>
                  <th scope="col">利用予定（JST）</th>
                  <th scope="col">状態・記録</th>
                  <th scope="col">操作</th>
                </tr>
              </thead>
              <tbody>
                {permits.map((permit) => (
                  <PermitRow
                    key={permit.id}
                    permit={permit}
                    now={now}
                    busy={busy}
                    spaceCode={spaceOptions.get(permit.spaceId) ?? permit.spaceCode}
                    onEdit={() => setEditing(permit)}
                    onCancel={() => setCanceling(permit)}
                    onTransition={async (action) => setError(await transition(permit, action))}
                  />
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty>条件に当てはまる許可がありません。</Empty>
        )}
      </section>
      {editing && (
        <Modal title="許可を変更" onClose={() => setEditing(null)}>
          <PermitForm
            spaces={data.spaces}
            now={now}
            permit={editing}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              setEditing(null);
              setError("");
              setNotice("許可を変更しました。");
            }}
          />
        </Modal>
      )}
      {canceling && (
        <ConfirmDialog
          title="駐車許可を取り消しますか？"
          description={`${canceling.plate} の許可を取り消します。履歴には取消として残ります。`}
          action="許可を取り消す"
          onClose={() => setCanceling(null)}
          onConfirm={() => transition(canceling, "cancel")}
        />
      )}
    </>
  );
}

function PermitRow({
  permit,
  now,
  busy,
  spaceCode,
  onEdit,
  onCancel,
  onTransition,
}: {
  permit: Permit;
  now: number;
  busy: boolean;
  spaceCode: string;
  onEdit: () => void;
  onCancel: () => void;
  onTransition: (action: "enter" | "exit") => Promise<void>;
}) {
  const status = getPermitStatus(permit, now);
  const editable = status === "scheduled" || (status === "overdue" && permit.enteredAt === null);
  const canEnter = status === "scheduled" && now >= permit.startAt;
  const canExit = permit.enteredAt !== null && permit.exitedAt === null;
  return (
    <tr id={`permit-${permit.id}`}>
      <td>
        <strong>{spaceCode}</strong>
        <small>{permit.plate}</small>
      </td>
      <td>
        <strong>
          {permit.visitor}（{kindLabels[permit.kind]}）
        </strong>
        <small>担当 {permit.host}</small>
        <small>{permit.purpose}</small>
      </td>
      <td>
        {formatJst(permit.startAt)}
        <small>～ {formatJst(permit.endAt)}</small>
      </td>
      <td>
        <Status status={status} />
        {permit.enteredAt !== null && <small>入場 {formatJst(permit.enteredAt)}</small>}
        {permit.exitedAt !== null && <small>出場 {formatJst(permit.exitedAt)}</small>}
        {permit.canceledAt !== null && <small>取消 {formatJst(permit.canceledAt)}</small>}
      </td>
      <td>
        <div className="action-group">
          {canEnter && (
            <button
              type="button"
              className="button button-primary"
              disabled={busy}
              onClick={() => onTransition("enter")}
            >
              入場
            </button>
          )}
          {canExit && (
            <button
              type="button"
              className="button button-primary"
              disabled={busy}
              onClick={() => onTransition("exit")}
            >
              出場
            </button>
          )}
          {editable && (
            <>
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                onClick={onEdit}
              >
                変更
              </button>
              <button
                type="button"
                className="button button-quiet-danger"
                disabled={busy}
                onClick={onCancel}
              >
                取消
              </button>
            </>
          )}
          {!editable && !canExit && "—"}
        </div>
      </td>
    </tr>
  );
}
