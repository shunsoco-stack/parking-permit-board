"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useBoard } from "./board-provider";
import { Message, RouteLink } from "./ui";

const navigation = [
  { href: "/", label: "駐車場ボード", shortLabel: "ボード", symbol: "▦" },
  { href: "/permits", label: "許可一覧", shortLabel: "許可一覧", symbol: "≡" },
  { href: "/permits/new", label: "新規許可", shortLabel: "新規許可", symbol: "+" },
  { href: "/spaces", label: "区画マスタ", shortLabel: "区画", symbol: "P" },
  { href: "/backup", label: "バックアップ", shortLabel: "保存", symbol: "↓" },
  { href: "/about", label: "このデモについて", shortLabel: "デモ情報", symbol: "ⓘ" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const [active, setActive] = useState("");
  const { snapshot } = useBoard();

  useEffect(() => {
    const pathname = window.location.pathname.replace(/\/$/, "") || "/";
    const current =
      navigation.find(({ href }) => href === pathname) ??
      navigation
        .slice(1)
        .reverse()
        .find(({ href }) => pathname.startsWith(href + "/"));
    const frame = window.requestAnimationFrame(() => setActive(current?.href ?? ""));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        本文へ移動
      </a>
      <aside className="sidebar">
        <RouteLink className="brand" href="/">
          <span className="brand-mark" aria-hidden="true">
            P
          </span>
          <span>
            <strong>駐車場許可ボード</strong>
            <small>（架空）港南オフィス</small>
          </span>
        </RouteLink>
        <nav className="site-nav" aria-label="メニュー">
          {navigation.map(({ href, label, shortLabel, symbol }) => (
            <RouteLink href={href} key={href} aria-current={href === active ? "page" : undefined}>
              <span className="nav-symbol" aria-hidden="true">
                {symbol}
              </span>
              <span className="nav-full">{label}</span>
              <span className="nav-short">{shortLabel}</span>
            </RouteLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span /> ブラウザ内に保存
        </div>
      </aside>
      <div className="app-column">
        <header className="topbar">
          <span className="topbar-location">（架空）港南オフィス</span>
          <span className="demo-label">
            <span /> デモ用の架空データです
          </span>
        </header>
        <main className="main-content" id="main" tabIndex={-1}>
          {(snapshot?.kind === "corrupt" || snapshot?.kind === "unavailable") && (
            <Message>
              {snapshot.error} <RouteLink href="/backup">バックアップを開く</RouteLink>
            </Message>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
