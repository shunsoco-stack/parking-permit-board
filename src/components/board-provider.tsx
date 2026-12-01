"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createSeed } from "@/lib/seed";
import {
  commitBoard,
  getBoardStorage,
  initializeBoard,
  readBoard,
  replaceBoard,
  STORAGE_KEY,
  withBoardLock,
  type BoardGuard,
  type BoardSnapshot,
  type BoardStorage,
} from "@/lib/storage";
import type { BoardData, Result } from "@/lib/types";

type BoardContextValue = {
  snapshot: BoardSnapshot | null;
  now: number | null;
  change: (update: (data: BoardData) => Result<BoardData>, guard?: BoardGuard) => Promise<string>;
  replace: (data: BoardData, expected: BoardSnapshot) => Promise<string>;
};

const BoardContext = createContext<BoardContextValue | null>(null);

export function BoardProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<BoardSnapshot | null>(null);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    function refresh() {
      if (!active) return;
      setNow(Date.now());
      setSnapshot(readBoard(getBoardStorage()));
    }
    function onStorage(event: StorageEvent) {
      if (event.key === STORAGE_KEY || event.key === null) refresh();
    }
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", onStorage);
    void withBoardLock(() => initializeBoard(getBoardStorage(), () => createSeed(Date.now())))
      .then((initial) => {
        if (active) {
          setSnapshot(initial);
          setNow(Date.now());
        }
      })
      .catch(refresh);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  async function run(operation: (storage: BoardStorage | null) => Result<BoardSnapshot>) {
    try {
      return await withBoardLock(() => {
        const storage = getBoardStorage();
        const result = operation(storage);
        setSnapshot(result.ok ? result.value : readBoard(storage));
        setNow(Date.now());
        return result.ok ? "" : result.error;
      });
    } catch {
      return "保存処理を実行できませんでした。保存領域の設定を確認してください。";
    }
  }

  const value: BoardContextValue = {
    snapshot,
    now,
    change: (update, guard) => run((storage) => commitBoard(storage, update, guard)),
    replace: (data, expected) => run((storage) => replaceBoard(storage, data, expected)),
  };

  return <BoardContext.Provider value={value}>{children}</BoardContext.Provider>;
}

export function useBoard() {
  const board = useContext(BoardContext);
  if (!board) throw new Error("BoardProvider is required");
  return board;
}
