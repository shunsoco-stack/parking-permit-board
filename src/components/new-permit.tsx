"use client";

import { useState } from "react";
import { useBoard } from "./board-provider";
import { PermitForm } from "./permit-form";
import { Loading, Message, PageHeading, RouteLink } from "./ui";

export function NewPermit() {
  const { snapshot, now } = useBoard();
  const [issuedId, setIssuedId] = useState<string | null>(null);
  return (
    <>
      <PageHeading title="新規許可" description="来客・業者の車に駐車許可を発行します。" />
      <div className="panel form-panel">
        {issuedId ? (
          <>
            <Message tone="success">駐車許可を発行しました。</Message>
            <div className="form-actions">
              <RouteLink
                className="button button-primary"
                href={`/permits#permit-${encodeURIComponent(issuedId)}`}
              >
                発行した許可を開く
              </RouteLink>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setIssuedId(null)}
              >
                続けて発行
              </button>
            </div>
          </>
        ) : snapshot?.kind === "ready" && now !== null ? (
          <>
            {!snapshot.data.spaces.some((space) => !space.disabled) && (
              <Message>
                利用できる区画がありません。<RouteLink href="/spaces">区画マスタを開く</RouteLink>
              </Message>
            )}
            <PermitForm spaces={snapshot.data.spaces} now={now} onSaved={setIssuedId} />
          </>
        ) : (
          <Loading ready={snapshot !== null} />
        )}
      </div>
    </>
  );
}
