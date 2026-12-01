"use client";

import { useState } from "react";
import { deleteSpace } from "@/lib/spaces";
import type { Space } from "@/lib/types";
import { useBoard } from "./board-provider";
import { ConfirmDialog, Modal } from "./dialog";
import { SpaceForm } from "./space-form";
import { Empty, Loading, Message, PageHeading } from "./ui";

export function SpaceManager() {
  const { snapshot, change } = useBoard();
  const [editing, setEditing] = useState<Space | "new" | null>(null);
  const [deleting, setDeleting] = useState<Space | null>(null);
  const [notice, setNotice] = useState("");
  const data = snapshot?.kind === "ready" ? snapshot.data : null;

  async function remove(space: Space) {
    const issue = await change((latest) => deleteSpace(latest, space.id, Date.now()), {
      kind: "space",
      value: space,
    });
    if (!issue) {
      setDeleting(null);
      setNotice(`区画 ${space.code} を削除しました。`);
    }
    return issue;
  }

  return (
    <>
      <PageHeading title="区画マスタ" description="駐車区画の番号、エリア、利用停止を管理します。">
        <button
          type="button"
          className="button button-primary"
          onClick={() => setEditing("new")}
          disabled={!data}
        >
          ＋ 区画を追加
        </button>
      </PageHeading>
      <Message tone="success">{notice}</Message>
      {!data && (
        <div className="panel">
          <Loading ready={snapshot !== null} />
        </div>
      )}
      {data && data.spaces.length === 0 && (
        <div className="panel">
          <Empty>区画が登録されていません。</Empty>
        </div>
      )}
      {data && data.spaces.length > 0 && (
        <ul className="master-grid" aria-label="登録済みの区画">
          {data.spaces.map((space) => (
            <li className="panel master-card" key={space.id}>
              <header>
                <h2>{space.code}</h2>
                <span className={`status ${space.disabled ? "status-canceled" : "status-parked"}`}>
                  {space.disabled ? "利用停止" : "許可発行可"}
                </span>
              </header>
              <p className="master-area">{space.area}</p>
              <p className="master-note">{space.notes || "備考なし"}</p>
              <div className="action-group">
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => setEditing(space)}
                  aria-label={`${space.code} を変更`}
                >
                  変更
                </button>
                <button
                  type="button"
                  className="button button-quiet-danger"
                  onClick={() => setDeleting(space)}
                  aria-label={`${space.code} を削除`}
                >
                  削除
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <Modal
          title={editing === "new" ? "区画を追加" : "区画を変更"}
          onClose={() => setEditing(null)}
        >
          <SpaceForm
            space={editing === "new" ? undefined : editing}
            onCancel={() => setEditing(null)}
            onSaved={() => {
              setNotice(editing === "new" ? "区画を追加しました。" : "区画を変更しました。");
              setEditing(null);
            }}
          />
        </Modal>
      )}
      {deleting && (
        <ConfirmDialog
          title="区画を削除しますか？"
          description={`区画 ${deleting.code} を削除します。残っている履歴は引き続き確認できます。`}
          action="区画を削除"
          onClose={() => setDeleting(null)}
          onConfirm={() => remove(deleting)}
        />
      )}
    </>
  );
}
