import { jstDayBounds, validTimestamp } from "./dates";
import type {
  BoardData,
  Permit,
  PermitAction,
  PermitFilters,
  PermitInput,
  PermitStatus,
  Result,
} from "./types";

export function normalizePlate(plate: string): string {
  return plate
    .normalize("NFKC")
    .replace(/[\s\u3000\p{Dash_Punctuation}−・]/gu, "")
    .toUpperCase();
}

export function isParked(permit: Permit): boolean {
  return permit.enteredAt !== null && permit.exitedAt === null;
}

export function getPermitStatus(permit: Permit, now: number): PermitStatus {
  if (permit.canceledAt !== null) return "canceled";
  if (permit.exitedAt !== null) return "departed";
  if (permit.endAt <= now) return "overdue";
  if (isParked(permit)) return "parked";
  return "scheduled";
}

export function overlaps(
  startAt: number,
  endAt: number,
  otherStartAt: number,
  otherEndAt: number,
): boolean {
  return startAt < otherEndAt && otherStartAt < endAt;
}

export function savePermit(data: BoardData, input: PermitInput, id: string): Result<BoardData> {
  const plate = input.plate.normalize("NFKC").trim();
  const visitor = input.visitor.trim();
  const host = input.host.trim();
  const purpose = input.purpose.trim();
  const { kind, startAt, endAt, spaceId } = input;
  const current = data.permits.find((permit) => permit.id === id);

  if (current && (current.enteredAt !== null || current.canceledAt !== null)) {
    return { ok: false, error: "入場済み・取消済みの許可は変更できません。" };
  }
  if (!normalizePlate(plate) || plate.length > 32) {
    return { ok: false, error: "車両番号を1〜32文字で入力してください。" };
  }
  if (!visitor || visitor.length > 60) {
    return { ok: false, error: "来訪者を1〜60文字で入力してください。" };
  }
  if (!host || host.length > 60) {
    return { ok: false, error: "担当者を1〜60文字で入力してください。" };
  }
  if (!purpose || purpose.length > 200) {
    return { ok: false, error: "目的を1〜200文字で入力してください。" };
  }
  if (kind !== "visitor" && kind !== "vendor") {
    return { ok: false, error: "種別は来客または業者を選択してください。" };
  }
  if (!validTimestamp(startAt) || !validTimestamp(endAt) || endAt <= startAt) {
    return { ok: false, error: "利用終了には利用開始より後の、有効な日時を入力してください。" };
  }

  const space = data.spaces.find((item) => item.id === spaceId);
  if (!space) return { ok: false, error: "登録されている区画を選択してください。" };

  const keepsExistingAllocation =
    current?.spaceId === spaceId && current.startAt === startAt && current.endAt === endAt;
  if (space.disabled && !keepsExistingAllocation) {
    return {
      ok: false,
      error: `区画「${space.code}」は利用停止中です。別の区画を選択してください。`,
    };
  }

  const conflicts = data.permits.filter(
    (permit) =>
      permit.id !== id &&
      permit.canceledAt === null &&
      permit.exitedAt === null &&
      overlaps(startAt, endAt, permit.startAt, permit.endAt),
  );
  if (conflicts.some((permit) => permit.spaceId === spaceId)) {
    return { ok: false, error: `区画「${space.code}」には重なる時間帯の許可があります。` };
  }
  if (conflicts.some((permit) => normalizePlate(permit.plate) === normalizePlate(plate))) {
    return { ok: false, error: `車両番号「${plate}」には重なる時間帯の許可があります。` };
  }

  const next: Permit = {
    id,
    plate,
    visitor,
    kind,
    host,
    purpose,
    startAt,
    endAt,
    spaceId,
    spaceCode: space.code,
    enteredAt: null,
    exitedAt: null,
    canceledAt: null,
  };
  const permits = current
    ? data.permits.map((permit) => (permit.id === id ? next : permit))
    : [...data.permits, next];
  return { ok: true, value: { ...data, permits } };
}

export function transitionPermit(
  data: BoardData,
  id: string,
  action: PermitAction,
  now: number,
): Result<BoardData> {
  const permit = data.permits.find((item) => item.id === id);
  if (!permit) return { ok: false, error: "対象の許可が見つかりません。" };
  if (!validTimestamp(now)) return { ok: false, error: "端末の日時を確認してください。" };
  if (permit.canceledAt !== null)
    return { ok: false, error: "この許可はすでに取り消されています。" };

  let next: Permit;
  switch (action) {
    case "cancel":
      if (permit.enteredAt !== null) {
        return {
          ok: false,
          error: "入場後の許可は取り消せません。車が帰ったら出場を記録してください。",
        };
      }
      next = { ...permit, canceledAt: now };
      break;
    case "exit":
      if (!isParked(permit) || permit.enteredAt === null) {
        return { ok: false, error: "出場を記録できるのは、現在入場中の車です。" };
      }
      if (now < permit.enteredAt) {
        return { ok: false, error: "現在時刻が入場時刻より前です。端末の日時を確認してください。" };
      }
      next = { ...permit, exitedAt: now };
      break;
    case "enter": {
      if (permit.enteredAt !== null) {
        return { ok: false, error: "この許可にはすでに入場の記録があります。" };
      }
      if (now < permit.startAt || now >= permit.endAt) {
        return { ok: false, error: "入場は許可の利用開始から終了前まで記録できます。" };
      }
      const space = data.spaces.find((item) => item.id === permit.spaceId);
      if (!space || space.disabled) {
        return {
          ok: false,
          error: "この区画は現在使えません。利用可能な区画に許可を変更してください。",
        };
      }
      const occupied = data.permits.some(
        (item) => item.spaceId === permit.spaceId && isParked(item),
      );
      if (occupied) {
        return { ok: false, error: `区画「${space.code}」には出場を記録していない車があります。` };
      }
      const duplicate = data.permits.some(
        (item) => isParked(item) && normalizePlate(item.plate) === normalizePlate(permit.plate),
      );
      if (duplicate) {
        return {
          ok: false,
          error: "同じ車両番号の車が入場中です。別の許可の出場記録を確認してください。",
        };
      }
      next = { ...permit, enteredAt: now };
      break;
    }
  }

  const permits = data.permits.map((item) => (item.id === id ? next : item));
  return { ok: true, value: { ...data, permits } };
}

export function filterPermits(permits: Permit[], filters: PermitFilters, now: number): Permit[] {
  const bounds = filters.date ? jstDayBounds(filters.date) : null;
  if (filters.date && !bounds) return [];
  const plate = normalizePlate(filters.plate ?? "");

  return permits
    .filter(
      (permit) =>
        (!bounds || overlaps(permit.startAt, permit.endAt, bounds.start, bounds.end)) &&
        (!filters.kind || permit.kind === filters.kind) &&
        (!filters.spaceId || permit.spaceId === filters.spaceId) &&
        (!plate || normalizePlate(permit.plate).includes(plate)) &&
        (!filters.status || getPermitStatus(permit, now) === filters.status),
    )
    .sort((first, second) => second.startAt - first.startAt || first.id.localeCompare(second.id));
}
