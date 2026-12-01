import type { ComponentProps, ReactNode } from "react";
import type { PermitKind, PermitStatus } from "@/lib/types";

export const statusLabels: Record<PermitStatus, string> = {
  scheduled: "予定",
  parked: "入場中",
  departed: "出場済み",
  overdue: "超過",
  canceled: "取消",
};
export const kindLabels: Record<PermitKind, string> = { visitor: "来客", vendor: "業者" };

export function Status({ status }: { status: PermitStatus }) {
  return <span className={`status status-${status}`}>{statusLabels[status]}</span>;
}

export function RouteLink(props: ComponentProps<"a">) {
  // This loads the full HTML shell that the service worker precaches.
  return <a {...props} />;
}

export function PageHeading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="heading-actions">{children}</div>}
    </header>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty-state">
      <p>{children}</p>
    </div>
  );
}

export function Loading({ ready }: { ready: boolean }) {
  return (
    <Empty>{ready ? "表示できる保存データがありません。" : "保存データを読み込んでいます…"}</Empty>
  );
}

export function Message({
  tone = "error",
  children,
}: {
  tone?: "error" | "success";
  children: ReactNode;
}) {
  if (!children) return null;
  return (
    <div className={`message ${tone}-message`} role={tone === "error" ? "alert" : "status"}>
      {children}
    </div>
  );
}
