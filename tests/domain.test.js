import assert from "node:assert/strict";
import { test } from "node:test";
import { MINUTE, parseJst } from "../src/lib/dates.ts";
import { getBoardOverview } from "../src/lib/occupancy.ts";
import {
  filterPermits,
  getPermitStatus,
  normalizePlate,
  overlaps,
  savePermit,
  transitionPermit,
} from "../src/lib/permits.ts";
import { deleteSpace, normalizeSpaceCode, saveSpace } from "../src/lib/spaces.ts";

const now = parseJst("2026-12-01", "10:00");
const later = now + 60 * MINUTE;
const space = { id: "a", code: "A-01", area: "来客用", notes: "", disabled: false };
const other = { ...space, id: "b", code: "B-02", area: "業者用" };
const disabled = { ...space, id: "c", code: "C-03", disabled: true };
const input = {
  plate: "架空湾 310 そ 14-27",
  visitor: "お客様A",
  kind: "visitor",
  host: "受付担当",
  purpose: "打ち合わせ",
  startAt: now,
  endAt: later,
  spaceId: space.id,
};
const permit = {
  ...input,
  id: "p",
  spaceCode: space.code,
  enteredAt: null,
  exitedAt: null,
  canceledAt: null,
};

function board(...permits) {
  return { version: 1, spaces: [space, other, disabled], permits };
}

for (const [name, change, expected] of [
  ["利用開始前", { startAt: now + MINUTE }, "scheduled"],
  ["許可開始直後", {}, "scheduled"],
  ["入場中", { enteredAt: now }, "parked"],
  ["終了と同時刻", { endAt: now }, "overdue"],
  ["超過・入場済み", { enteredAt: now - 5 * MINUTE, endAt: now - MINUTE }, "overdue"],
  ["超過・入場なし", { endAt: now - MINUTE }, "overdue"],
  ["出場済み", { endAt: now, enteredAt: now - MINUTE, exitedAt: now }, "departed"],
  ["取消", { endAt: now, canceledAt: now }, "canceled"],
]) {
  test(`${name}の状態判定`, () =>
    assert.equal(getPermitStatus({ ...permit, ...change }, now), expected));
}

for (const [name, value, expected] of [
  ["一部が重なる", [0, 8, 7, 10], true],
  ["完全に含まれる", [0, 8, 2, 6], true],
  ["同じ時間帯", [0, 8, 0, 8], true],
  ["終了から続けて利用", [0, 8, 8, 10], false],
  ["開始前に前の利用が終了", [8, 10, 0, 8], false],
  ["時間帯が異なる", [0, 4, 5, 9], false],
]) {
  test(`重複判定 ${name}`, () => assert.equal(overlaps(...value), expected));
}

for (const [name, change, message] of [
  ["空の車両番号", { plate: "  - " }, "車両番号"],
  ["空の来訪者", { visitor: "　" }, "来訪者"],
  ["空の担当者", { host: "" }, "担当者"],
  ["空の目的", { purpose: " " }, "目的"],
  ["不明な種別", { kind: "other" }, "種別"],
  ["終了が開始より前", { endAt: now - MINUTE }, "利用終了"],
  ["開始と終了が同じ", { endAt: now }, "利用終了"],
  ["無効な開始日時", { startAt: NaN }, "利用終了"],
  ["無効な終了日時", { endAt: Infinity }, "利用終了"],
  ["未登録区画", { spaceId: "unknown" }, "登録されている区画"],
  ["停止中の区画", { spaceId: "c" }, "利用停止中"],
]) {
  test(`許可を拒否する ${name}`, () => {
    const result = savePermit(board(), { ...input, ...change }, "n");
    assert.equal(result.ok, false);
    assert.ok(result.error.includes(message));
  });
}

test("新しい許可を元データを書き換えず発行する", () => {
  const before = board();
  const result = savePermit(before, { ...input, visitor: " 来客A ", host: " 窓口 " }, "n");
  assert.equal(result.ok, true);
  assert.equal(before.permits.length, 0);
  assert.deepEqual(result.value.permits[0], { ...permit, id: "n", visitor: "来客A", host: "窓口" });
});

test("重なる同じ区画を拒否する", () => {
  const result = savePermit(board(permit), { ...input, plate: "見本町 501 こ 88-24" }, "new");
  assert.equal(result.ok, false);
  assert.match(result.error, /区画/);
});

test("別区画で同じ車両番号の重複を拒否する", () => {
  const result = savePermit(
    board(permit),
    { ...input, spaceId: "b", plate: "架空湾３１０そ１４ー２７".replace("ー", "−") },
    "new",
  );
  assert.equal(result.ok, false);
  assert.match(result.error, /車両番号/);
});

test("同じ区画と車両番号の連続利用を登録できる", () => {
  const result = savePermit(
    board(permit),
    { ...input, startAt: later, endAt: later + MINUTE },
    "new",
  );
  assert.equal(result.ok, true);
  assert.equal(result.value.permits.length, 2);
});

test("出場済みの許可は重複を妨げない", () => {
  const before = board({ ...permit, enteredAt: now, exitedAt: now + MINUTE });
  assert.equal(savePermit(before, input, "new").ok, true);
});

test("取消済みの許可は重複を妨げない", () => {
  assert.equal(savePermit(board({ ...permit, canceledAt: now }), input, "new").ok, true);
});

test("既存の自分の許可と重複する時間に変更できる", () => {
  const result = savePermit(board(permit), { ...input, host: "別の担当" }, permit.id);
  assert.equal(result.ok, true);
  assert.equal(result.value.permits[0].host, "別の担当");
  assert.equal(result.value.permits.length, 1);
});

test("入場済みの許可を変更できない", () => {
  assert.equal(savePermit(board({ ...permit, enteredAt: now }), input, permit.id).ok, false);
});

test("取消済みの許可を変更できない", () => {
  assert.equal(savePermit(board({ ...permit, canceledAt: now }), input, permit.id).ok, false);
});

test("停止後も既存許可の利用枠を保ったまま担当者を変更できる", () => {
  const existing = { ...permit, spaceId: disabled.id, spaceCode: disabled.code };
  const result = savePermit(
    board(existing),
    { ...input, spaceId: disabled.id, host: "別の担当" },
    existing.id,
  );
  assert.equal(result.ok, true);
});

test("停止区画に既存許可を移し直せない", () => {
  assert.equal(savePermit(board(permit), { ...input, spaceId: disabled.id }, permit.id).ok, false);
});

for (const [name, item, action, timestamp, expected] of [
  ["開始時刻の入場", permit, "enter", now, true],
  ["開始前の入場", permit, "enter", now - MINUTE, false],
  ["終了時刻の入場", permit, "enter", later, false],
  ["利用停止区画への入場", { ...permit, spaceId: "c" }, "enter", now, false],
  ["入場後の取消", { ...permit, enteredAt: now }, "cancel", later, false],
  ["入場後の再入場", { ...permit, enteredAt: now }, "enter", now + MINUTE, false],
  ["入場なしの出場", permit, "exit", now + MINUTE, false],
  ["同時刻の出場", { ...permit, enteredAt: now }, "exit", now, true],
  ["超過後の出場", { ...permit, enteredAt: now }, "exit", later + MINUTE, true],
  ["時計巻き戻り中の出場", { ...permit, enteredAt: now }, "exit", now - MINUTE, false],
  ["出場後の再出場", { ...permit, enteredAt: now, exitedAt: now + MINUTE }, "exit", later, false],
  ["出場後の取消", { ...permit, enteredAt: now, exitedAt: now + MINUTE }, "cancel", later, false],
  ["入場前の取消", permit, "cancel", now - MINUTE, true],
  ["未入場の超過取消", permit, "cancel", later, true],
  ["取消の再実行", { ...permit, canceledAt: now }, "cancel", later, false],
  ["取消後の入場", { ...permit, canceledAt: now }, "enter", now, false],
]) {
  test(name, () =>
    assert.equal(transitionPermit(board(item), item.id, action, timestamp).ok, expected),
  );
}

test("前の車が超過して残っている区画に入場できない", () => {
  const previous = {
    ...permit,
    id: "previous",
    startAt: now - 60 * MINUTE,
    endAt: now,
    enteredAt: now - 45 * MINUTE,
  };
  const result = transitionPermit(board(previous, permit), permit.id, "enter", now);
  assert.equal(result.ok, false);
  assert.match(result.error, /区画/);
});

test("違う区画に同じ車が残っている間は入場できない", () => {
  const previous = {
    ...permit,
    id: "previous",
    spaceId: "b",
    startAt: now - 60 * MINUTE,
    endAt: now,
    enteredAt: now - 45 * MINUTE,
  };
  const result = transitionPermit(board(previous, permit), permit.id, "enter", now);
  assert.equal(result.ok, false);
  assert.match(result.error, /車両番号/);
});

test("出場を記録すると区画を後続車が使える", () => {
  const previous = {
    ...permit,
    id: "previous",
    startAt: now - 60 * MINUTE,
    endAt: now,
    enteredAt: now - 45 * MINUTE,
  };
  const exited = transitionPermit(board(previous, permit), previous.id, "exit", now);
  assert.equal(exited.ok, true);
  assert.equal(transitionPermit(exited.value, permit.id, "enter", now).ok, true);
});

test("区画番号の全角、半角、大小、空白を正規化する", () =>
  assert.equal(normalizeSpaceCode(" ａ－０１ "), "A-01"));
test("車両番号の全角数字、空白、ハイフンを正規化する", () =>
  assert.equal(normalizePlate(" 架空湾　３１０　そ　１４－２７ "), "架空湾310そ1427"));

test("空白や全角が異なる区画番号の重複を拒否する", () => {
  const result = saveSpace(board(), { ...space, code: "ａ － ０１" }, "d");
  assert.equal(result.ok, false);
  assert.match(result.error, /すでに登録/);
});

test("同じ区画番号のまま停止にできる", () => {
  const result = saveSpace(board(), { ...space, disabled: true }, space.id);
  assert.equal(result.ok, true);
  assert.equal(result.value.spaces.find(({ id }) => id === space.id).disabled, true);
});

test("区画追加で空白を取り除く", () => {
  const result = saveSpace(
    board(),
    { code: "　D-01", area: " 業者用 ", notes: " 搬入口 ", disabled: false },
    "d",
  );
  assert.deepEqual(result.value.spaces.at(-1), {
    id: "d",
    code: "D-01",
    area: "業者用",
    notes: "搬入口",
    disabled: false,
  });
});

for (const [name, item, expected] of [
  ["現在有効", permit, false],
  ["将来有効", { ...permit, startAt: later, endAt: later + MINUTE }, false],
  ["超過し入場中", { ...permit, enteredAt: now - MINUTE, endAt: now }, false],
  ["超過し未入場", { ...permit, endAt: now }, true],
  ["出場済み", { ...permit, enteredAt: now, exitedAt: now }, true],
  ["取消済み", { ...permit, canceledAt: now }, true],
]) {
  test(`区画を削除するときの許可の扱い ${name}`, () => {
    const result = deleteSpace(board(item), space.id, now);
    assert.equal(result.ok, expected);
    if (result.ok) assert.deepEqual(result.value.permits, [item]);
  });
}

test("存在しない区画の削除を拒否する", () =>
  assert.equal(deleteSpace(board(), "d", now).ok, false));

for (const [key, value, expected] of [
  ["date", "2026-12-01", true],
  ["date", "2026-12-02", false],
  ["date", "2026-12-32", false],
  ["kind", "visitor", true],
  ["kind", "vendor", false],
  ["spaceId", "a", true],
  ["spaceId", "b", false],
  ["plate", "１４－２７", true],
  ["plate", "99", false],
  ["status", "scheduled", true],
  ["status", "canceled", false],
]) {
  test(`履歴を絞り込む ${key}=${value}`, () => {
    assert.equal(filterPermits([permit], { [key]: value }, now).length, Number(expected));
  });
}

test("日付の絞り込みは日付をまたぐ利用を両日で表示する", () => {
  const record = {
    ...permit,
    startAt: parseJst("2026-11-30", "23:00"),
    endAt: parseJst("2026-12-01", "00:30"),
  };
  assert.equal(filterPermits([record], { date: "2026-11-30" }, now).length, 1);
  assert.equal(filterPermits([record], { date: "2026-12-01" }, now).length, 1);
});

test("利用が0時までなら翌日は含まない", () => {
  const record = {
    ...permit,
    startAt: parseJst("2026-11-30", "23:00"),
    endAt: parseJst("2026-12-01", "00:00"),
  };
  assert.equal(filterPermits([record], { date: "2026-12-01" }, now).length, 0);
});

test("期限まで30分の許可を表示し、31分の許可は表示しない", () => {
  const first = { ...permit, endAt: now + 30 * MINUTE };
  const second = { ...permit, id: "later", endAt: now + 31 * MINUTE, spaceId: "b" };
  assert.deepEqual(getBoardOverview(board(first, second), now).soon, [first]);
});

test("期限切れの未入場と超過で駐車中の区画を区別する", () => {
  const missed = { ...permit, endAt: now - MINUTE };
  const parked = {
    ...permit,
    id: "parked",
    spaceId: "b",
    enteredAt: now - 20 * MINUTE,
    endAt: now,
  };
  const overview = getBoardOverview(board(missed, parked), now);
  assert.deepEqual(overview.overdue, [missed, parked]);
  assert.deepEqual(
    overview.spaces.map(({ state }) => state),
    ["available", "overdue", "disabled"],
  );
});

test("開始前と開始時刻で空き状態が変わる", () => {
  assert.equal(getBoardOverview(board(permit), now - MINUTE).spaces[0].state, "available");
  assert.equal(getBoardOverview(board(permit), now).spaces[0].state, "reserved");
});
