import { parseStoredBoard } from "./backup";
import type { BoardData, Permit, Result, Space } from "./types";

export const STORAGE_KEY = "ppb:v1";
export const RECOVERY_KEY = "ppb:v1:recovery";

const unavailable =
  "ブラウザの保存領域を利用できません。ブラウザの設定と空き容量を確認してください。";
const changed = "編集中に別のタブで保存データが更新されました。最新の内容を開き直してください。";

export type BoardStorage = Pick<Storage, "getItem" | "setItem">;

export type ReadyBoard = { kind: "ready"; data: BoardData; raw: string };
export type BoardSnapshot =
  | ReadyBoard
  | { kind: "missing"; raw: null }
  | { kind: "corrupt"; raw: string; error: string }
  | { kind: "unavailable"; error: string };

export type BoardGuard = { kind: "permit"; value: Permit } | { kind: "space"; value: Space };

export function getBoardStorage(): BoardStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export async function withBoardLock<T>(operation: () => T): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request(STORAGE_KEY, operation);
  }
  return operation();
}

export function readBoard(storage: BoardStorage | null): BoardSnapshot {
  if (!storage) return { kind: "unavailable", error: unavailable };

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw === null) return { kind: "missing", raw };
    const parsed = parseStoredBoard(raw);
    if (parsed.ok) return { kind: "ready", data: parsed.value, raw };
    return {
      kind: "corrupt",
      raw,
      error: "保存データを読み込めません。保存されていた原文は残っています。",
    };
  } catch {
    return { kind: "unavailable", error: unavailable };
  }
}

function writeBoard(storage: BoardStorage, data: BoardData): ReadyBoard {
  const raw = JSON.stringify(data);
  storage.setItem(STORAGE_KEY, raw);
  return { kind: "ready", data, raw };
}

export function initializeBoard(
  storage: BoardStorage | null,
  seed: () => BoardData,
): BoardSnapshot {
  const existing = readBoard(storage);
  if (existing.kind !== "missing" || !storage) return existing;

  try {
    return writeBoard(storage, seed());
  } catch {
    return { kind: "unavailable", error: unavailable };
  }
}

function matchesOpenedRecord(data: BoardData, guard: BoardGuard) {
  if (guard.kind === "space") {
    const before = guard.value;
    const space = data.spaces.find(({ id }) => id === before.id);
    return (
      space &&
      space.code === before.code &&
      space.area === before.area &&
      space.notes === before.notes &&
      space.disabled === before.disabled
    );
  }

  const before = guard.value;
  const permit = data.permits.find(({ id }) => id === before.id);
  return (
    permit &&
    permit.plate === before.plate &&
    permit.visitor === before.visitor &&
    permit.kind === before.kind &&
    permit.host === before.host &&
    permit.purpose === before.purpose &&
    permit.startAt === before.startAt &&
    permit.endAt === before.endAt &&
    permit.spaceId === before.spaceId &&
    permit.spaceCode === before.spaceCode &&
    permit.enteredAt === before.enteredAt &&
    permit.exitedAt === before.exitedAt &&
    permit.canceledAt === before.canceledAt
  );
}

export function commitBoard(
  storage: BoardStorage | null,
  update: (latest: BoardData) => Result<BoardData>,
  guard?: BoardGuard,
): Result<ReadyBoard> {
  const current = readBoard(storage);
  if (current.kind === "missing") {
    return { ok: false, error: "保存データが見つかりません。ページを開き直してください。" };
  }
  if (current.kind !== "ready") return { ok: false, error: current.error };
  if (guard && !matchesOpenedRecord(current.data, guard)) {
    return { ok: false, error: changed };
  }

  const result = update(current.data);
  if (!result.ok) return result;

  try {
    if (!storage) return { ok: false, error: unavailable };
    if (storage.getItem(STORAGE_KEY) !== current.raw) return { ok: false, error: changed };
    return { ok: true, value: writeBoard(storage, result.value) };
  } catch {
    return { ok: false, error: unavailable };
  }
}

function archiveCorrupt(storage: BoardStorage, raw: string) {
  let key = RECOVERY_KEY;
  let suffix = 1;
  let existing = storage.getItem(key);

  while (existing !== null && existing !== raw) {
    key = `${RECOVERY_KEY}:${suffix}`;
    suffix += 1;
    existing = storage.getItem(key);
  }

  if (existing === null) storage.setItem(key, raw);
}

export function replaceBoard(
  storage: BoardStorage | null,
  data: BoardData,
  expected: BoardSnapshot,
): Result<ReadyBoard> {
  if (expected.kind === "unavailable") return { ok: false, error: expected.error };
  const current = readBoard(storage);
  if (current.kind === "unavailable" || !storage) return { ok: false, error: unavailable };
  if (current.raw !== expected.raw) return { ok: false, error: changed };

  const validation = parseStoredBoard(JSON.stringify(data));
  if (!validation.ok) return validation;

  try {
    if (current.kind === "corrupt") archiveCorrupt(storage, current.raw);
    if (storage.getItem(STORAGE_KEY) !== current.raw) return { ok: false, error: changed };
    return { ok: true, value: writeBoard(storage, validation.value) };
  } catch {
    return { ok: false, error: unavailable };
  }
}
