import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DAY,
  MINUTE,
  formatJst,
  jstDate,
  jstDayBounds,
  jstTime,
  parseJst,
  validTimestamp,
} from "../src/lib/dates.ts";
import { getBoardOverview } from "../src/lib/occupancy.ts";
import { getPermitStatus } from "../src/lib/permits.ts";
import { createSeed } from "../src/lib/seed.ts";

for (const [date, time, iso] of [
  ["2026-12-01", "00:00", "2026-11-30T15:00:00.000Z"],
  ["2026-12-01", "08:59", "2026-11-30T23:59:00.000Z"],
  ["2026-12-01", "09:00", "2026-12-01T00:00:00.000Z"],
  ["2024-02-29", "23:59", "2024-02-29T14:59:00.000Z"],
  ["2027-01-01", "00:00", "2026-12-31T15:00:00.000Z"],
  ["0001-01-01", "00:00", "0000-12-31T15:00:00.000Z"],
]) {
  test(`日本時間を変換する ${date} ${time}`, () => {
    const value = parseJst(date, time);
    assert.equal(value, Date.parse(iso));
    assert.equal(jstDate(value), date);
    assert.equal(jstTime(value), time);
    assert.equal(formatJst(value), date + " " + time);
  });
}

for (const [date, time] of [
  ["2026-2-01", "00:00"],
  ["2026-02-1", "00:00"],
  ["26-02-01", "00:00"],
  ["2026/02/01", "00:00"],
  ["2026-02-29", "00:00"],
  ["2026-04-31", "00:00"],
  ["2026-00-01", "00:00"],
  ["2026-13-01", "00:00"],
  ["2026-02-00", "00:00"],
  ["2026-02-32", "00:00"],
  ["0000-01-01", "00:00"],
  ["2026-02-01 ", "00:00"],
  ["2026-02-01", "24:00"],
  ["2026-02-01", "12:60"],
  ["2026-02-01", "9:00"],
  ["2026-02-01", "09:00:12"],
  ["2026-02-01", ""],
  ["", "09:00"],
]) {
  test(`無効な日付・時刻を拒否する ${JSON.stringify([date, time])}`, () => {
    assert.equal(parseJst(date, time), null);
  });
}

test("月末の日付範囲は翌月の0時までである", () => {
  const bounds = jstDayBounds("2026-11-30");
  assert.equal(bounds.end - bounds.start, DAY);
  assert.equal(jstDate(bounds.end), "2026-12-01");
  assert.equal(jstTime(bounds.end), "00:00");
});
test("存在しない日の範囲を返さない", () => assert.equal(jstDayBounds("2024-02-30"), null));
test("日付と時刻の末尾に改行がある入力を拒否する", () => {
  assert.equal(parseJst("2026-12-01\n", "00:00"), null);
  assert.equal(parseJst("2026-12-01", "00:00\n"), null);
});
test("うるう日の日付範囲は翌日までである", () => {
  assert.equal(jstDate(jstDayBounds("2024-02-29").end), "2024-03-01");
});

for (const value of [NaN, Infinity, 1.25, Number.MAX_SAFE_INTEGER, Date.parse("+010000-01-01")]) {
  test(`日時として表示できない値を拒否する ${value}`, () => {
    assert.equal(validTimestamp(value), false);
  });
}

for (const [date, time] of [
  ["2026-11-30", "00:00"],
  ["2026-11-30", "00:05"],
  ["2026-11-30", "23:59"],
  ["2026-12-01", "00:00"],
  ["2027-01-01", "00:03"],
  ["2024-02-29", "00:30"],
  ["2024-02-29", "14:05"],
]) {
  test(`現在の許可と過去の履歴を混ぜてシードする ${date} ${time}`, () => {
    const now = parseJst(date, time);
    const board = createSeed(now);
    const overview = getBoardOverview(board, now);
    const active = board.permits.filter((permit) => permit.startAt <= now && now < permit.endAt);
    assert.ok(active.length >= 3);
    assert.ok(active.some((permit) => getPermitStatus(permit, now) === "parked"));
    assert.ok(overview.today.length >= 3);
    assert.ok(overview.overdue.length >= 1);
    assert.ok(overview.soon.length >= 1);
    assert.ok(overview.available.length >= 1);
    assert.ok(
      board.permits.some((permit) => permit.exitedAt !== null && permit.exitedAt <= now - DAY),
    );
    assert.ok(board.permits.every((permit) => permit.endAt > permit.startAt));
  });
}

test("既定の区画を用途と停止状態に分ける", () => {
  const board = createSeed(parseJst("2026-12-01", "10:00"));
  assert.ok(board.spaces.length >= 6 && board.spaces.length <= 10);
  assert.equal(board.spaces.filter((space) => space.disabled).length, 1);
  assert.deepEqual(new Set(board.spaces.map((space) => space.area)), new Set(["来客用", "業者用"]));
});

test("デモの許可は異なる目的、期間、過去の日を持つ", () => {
  const { permits } = createSeed(parseJst("2026-12-01", "10:00"));
  assert.equal(new Set(permits.map((permit) => permit.purpose)).size, permits.length);
  assert.ok(new Set(permits.map((permit) => (permit.endAt - permit.startAt) / MINUTE)).size >= 5);
  assert.ok(new Set(permits.map((permit) => jstDate(permit.startAt))).size >= 4);
  assert.ok(permits.some((permit) => permit.canceledAt !== null));
  assert.ok(permits.every((permit) => /^(架空湾|見本町|サンプル)/.test(permit.plate)));
});

test("初期化ごとに共有していないレコードを返す", () => {
  const now = parseJst("2026-12-01", "10:00");
  const first = createSeed(now);
  first.spaces[0].notes = "テスト";
  first.permits[0].purpose = "テスト";
  const second = createSeed(now);
  assert.notEqual(second.spaces[0].notes, "テスト");
  assert.notEqual(second.permits[0].purpose, "テスト");
});
