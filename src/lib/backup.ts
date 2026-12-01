import { jstDate, validTimestamp } from "./dates";
import { normalizePlate } from "./permits";
import { normalizeSpaceCode } from "./spaces";
import type { BoardData, Permit, Result, Space } from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonblank(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isTimestamp(value: unknown): value is number {
  return typeof value === "number" && validTimestamp(value);
}

function isNullableTimestamp(value: unknown): value is number | null {
  return value === null || isTimestamp(value);
}

function isSpace(value: unknown): value is Space {
  return (
    isRecord(value) &&
    isNonblank(value.id) &&
    isNonblank(value.code) &&
    normalizeSpaceCode(value.code) !== "" &&
    isNonblank(value.area) &&
    typeof value.notes === "string" &&
    typeof value.disabled === "boolean"
  );
}

function isPermit(value: unknown): value is Permit {
  if (
    !isRecord(value) ||
    !isNonblank(value.id) ||
    !isNonblank(value.plate) ||
    normalizePlate(value.plate) === "" ||
    !isNonblank(value.visitor) ||
    (value.kind !== "visitor" && value.kind !== "vendor") ||
    !isNonblank(value.host) ||
    !isNonblank(value.purpose) ||
    !isNonblank(value.spaceId) ||
    !isNonblank(value.spaceCode) ||
    !isTimestamp(value.startAt) ||
    !isTimestamp(value.endAt) ||
    value.endAt <= value.startAt ||
    !isNullableTimestamp(value.enteredAt) ||
    !isNullableTimestamp(value.exitedAt) ||
    !isNullableTimestamp(value.canceledAt)
  ) {
    return false;
  }

  if (value.canceledAt !== null) {
    return value.enteredAt === null && value.exitedAt === null;
  }
  if (value.enteredAt === null) return value.exitedAt === null;

  return (
    value.enteredAt >= value.startAt &&
    value.enteredAt < value.endAt &&
    (value.exitedAt === null || value.exitedAt >= value.enteredAt)
  );
}

function isBoardData(value: unknown): value is BoardData {
  if (!isRecord(value) || value.version !== 1) return false;

  const { spaces, permits } = value;
  return (
    Array.isArray(spaces) &&
    spaces.every(isSpace) &&
    Array.isArray(permits) &&
    permits.every(isPermit) &&
    new Set(spaces.map(({ id }) => id)).size === spaces.length &&
    new Set(spaces.map(({ code }) => normalizeSpaceCode(code))).size === spaces.length &&
    new Set(permits.map(({ id }) => id)).size === permits.length
  );
}

export function parseStoredBoard(raw: string): Result<BoardData> {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return { ok: false, error: "JSON として読み込めません。ファイルの内容を確認してください。" };
  }

  if (!isBoardData(value)) {
    return {
      ok: false,
      error: "区画・許可の項目や日時、またはバックアップの形式が正しくありません。",
    };
  }
  return { ok: true, value };
}

function hasOverlaps(permits: Permit[], keyFor: (permit: Permit) => string) {
  const latestEnd = new Map<string, number>();
  const open = permits
    .filter((permit) => permit.canceledAt === null && permit.exitedAt === null)
    .sort((left, right) => left.startAt - right.startAt);

  for (const permit of open) {
    const key = keyFor(permit);
    const end = latestEnd.get(key);
    if (end !== undefined && permit.startAt < end) return true;
    latestEnd.set(key, permit.endAt);
  }
  return false;
}

export function parseBackup(raw: string, now: number): Result<BoardData> {
  const result = parseStoredBoard(raw);
  if (!result.ok) return result;

  const { permits, spaces } = result.value;
  const knownSpaces = new Set(spaces.map(({ id }) => id));
  const occupiedSpaceIds = new Set<string>();
  const occupiedPlates = new Set<string>();

  for (const permit of permits) {
    const recordedTimes = [permit.enteredAt, permit.exitedAt, permit.canceledAt];
    if (recordedTimes.some((time) => time !== null && time > now)) {
      return {
        ok: false,
        error:
          "現在より後の入場・出場・取消記録があります。端末の日時とファイルを確認してください。",
      };
    }

    const parked = permit.enteredAt !== null && permit.exitedAt === null;
    const valid =
      permit.canceledAt === null && permit.exitedAt === null && (parked || permit.endAt > now);
    if (valid && !knownSpaces.has(permit.spaceId)) {
      return { ok: false, error: "有効な許可に、登録されていない区画が指定されています。" };
    }

    if (parked) {
      const plate = normalizePlate(permit.plate);
      if (occupiedSpaceIds.has(permit.spaceId) || occupiedPlates.has(plate)) {
        return { ok: false, error: "同じ区画または車両に入場中の記録が重複しています。" };
      }
      occupiedSpaceIds.add(permit.spaceId);
      occupiedPlates.add(plate);
    }
  }

  if (hasOverlaps(permits, (permit) => permit.spaceId)) {
    return { ok: false, error: "同じ区画で利用予定が重なっています。" };
  }
  if (hasOverlaps(permits, (permit) => normalizePlate(permit.plate))) {
    return { ok: false, error: "同じ車両番号で利用予定が重なっています。" };
  }

  return result;
}

export function serializeBackup(data: BoardData) {
  return JSON.stringify(data, null, 2);
}

export function backupFilename(now: number) {
  return `parking-permit-board-${jstDate(now)}.json`;
}
