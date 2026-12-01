import type { BoardData, Result, SpaceInput } from "./types";

export function normalizeSpaceCode(code: string): string {
  return code.normalize("NFKC").replace(/\s/g, "").toUpperCase();
}

export function saveSpace(data: BoardData, input: SpaceInput, id: string): Result<BoardData> {
  const code = input.code.normalize("NFKC").trim();
  const area = input.area.trim();
  const notes = input.notes.trim();

  if (!code || code.length > 24) {
    return { ok: false, error: "区画番号を1〜24文字で入力してください。" };
  }
  if (!area || area.length > 40) {
    return { ok: false, error: "エリアを1〜40文字で入力してください。" };
  }
  if (notes.length > 200) {
    return { ok: false, error: "備考を200文字以内で入力してください。" };
  }

  const matches = data.spaces.some(
    (space) => space.id !== id && normalizeSpaceCode(space.code) === normalizeSpaceCode(code),
  );
  if (matches) return { ok: false, error: `区画番号「${code}」はすでに登録されています。` };

  const next = { id, code, area, notes, disabled: input.disabled };
  const exists = data.spaces.some((space) => space.id === id);
  const spaces = exists
    ? data.spaces.map((space) => (space.id === id ? next : space))
    : [...data.spaces, next];
  return { ok: true, value: { ...data, spaces } };
}

export function deleteSpace(data: BoardData, id: string, now: number): Result<BoardData> {
  const space = data.spaces.find((item) => item.id === id);
  if (!space) return { ok: false, error: "対象の区画が見つかりません。" };

  const inUse = data.permits.some(
    (permit) =>
      permit.spaceId === id &&
      permit.canceledAt === null &&
      permit.exitedAt === null &&
      (permit.endAt > now || permit.enteredAt !== null),
  );
  if (inUse) {
    return {
      ok: false,
      error: `区画「${space.code}」には有効な許可か入場中の車があります。対象の許可を確認してください。`,
    };
  }

  return { ok: true, value: { ...data, spaces: data.spaces.filter((item) => item.id !== id) } };
}
