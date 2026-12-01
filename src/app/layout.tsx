import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { BoardProvider } from "@/components/board-provider";
import { ServiceWorkerRegistration } from "@/components/service-worker-registration";
import "./globals.css";
import "./shell.css";
import "./dashboard.css";
import "./records.css";

export const metadata: Metadata = {
  title: { default: "駐車場許可ボード", template: "%s | 駐車場許可ボード" },
  description: "来客・業者の駐車許可と区画の利用状況を確認する、架空の事業所向けデモ。",
  icons: [{ url: "/parking-icon.svg", type: "image/svg+xml", sizes: "any" }],
};

export const viewport: Viewport = { themeColor: "#173633", viewportFit: "cover" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <BoardProvider>
          <AppShell>{children}</AppShell>
          <ServiceWorkerRegistration />
        </BoardProvider>
      </body>
    </html>
  );
}
