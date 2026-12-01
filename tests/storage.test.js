import assert from "node:assert/strict";
import { test } from "node:test";
import { backupFilename, parseBackup, serializeBackup } from "../src/lib/backup.ts";
import { csvCell, permitsCsv, permitsCsvFilename } from "../src/lib/csv.ts";
import { createSeed } from "../src/lib/seed.ts";
import {
  commitBoard,
  initializeBoard,
  readBoard,
  replaceBoard,
  RECOVERY_KEY,
  STORAGE_KEY,
  withBoardLock,
} from "../src/lib/storage.ts";

const now = Date.parse("2026-12-01T15:10:00.000Z");
const past = now - 60_000;
const future = now + 60_000;
const baseSpace = { id: "space-test", code: "A-01", area: "来客用", notes: "", disabled: false };
const basePermit = {
  id: "permit-test",
  plate: "港南 500 さ 12-34",
  visitor: "来客A",
  kind: "visitor",
  host: "総務担当",
  purpose: "設備見学",
  startAt: past,
  endAt: future,
  spaceId: baseSpace.id,
  spaceCode: baseSpace.code,
  enteredAt: null,
  exitedAt: null,
  canceledAt: null,
};

function board(permit = {}, space = {}) {
  return {
    version: 1,
    spaces: [{ ...baseSpace, ...space }],
    permits: [{ ...basePermit, ...permit }],
  };
}

function memory() {
  const entries = new Map();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
  };
}

function setup(data = board()) {
  const storage = memory();
  initializeBoard(storage, () => data);
  return storage;
}

const ok = (value) => ({ ok: true, value });

for (const raw of ["", "{", "null", "[]", "{}", "true", "0", "undefined"]) {
  test(`JSON バックアップの不正な入力を拒否する ${JSON.stringify(raw)}`, () => {
    assert.equal(parseBackup(raw, now).ok, false);
  });
}

for (const [name, mutate] of Object.entries({
  version: (data) => {
    data.version = 2;
  },
  spaces: (data) => {
    data.spaces = {};
  },
  permits: (data) => {
    data.permits = null;
  },
  区画ID重複: (data) => {
    data.spaces.push({ ...baseSpace, code: "A-02" });
  },
  区画番号重複: (data) => {
    data.spaces.push({ ...baseSpace, id: "second", code: "Ａ - ０１" });
  },
  許可ID重複: (data) => {
    data.permits.push({ ...basePermit, plate: "別番号" });
  },
  存在しない区画: (data) => {
    data.permits[0].spaceId = "missing";
  },
})) {
  test(`バックアップは ${name} を拒否する`, () => {
    const data = board();
    mutate(data);
    assert.equal(parseBackup(serializeBackup(data), now).ok, false);
  });
}

for (const [name, overrides] of Object.entries({
  開始日時の型: { startAt: "2026-12-02" },
  終了日時が開始日時より前: { endAt: past - 1 },
  終了日時が開始日時と同じ: { endAt: past },
  日時が有効範囲の外: { startAt: -9e15 },
  車両番号が空: { plate: "　" },
  来訪者が空: { visitor: "" },
  担当者が空: { host: " " },
  目的が空: { purpose: "" },
  種別が不明: { kind: "other" },
  入場記録が無い出場: { exitedAt: past },
  入場後の取消: { enteredAt: past, canceledAt: now },
  開始より早い入場: { enteredAt: past - 1 },
  入場より早い出場: { enteredAt: now, exitedAt: past },
  未来の入場: { enteredAt: now + 1 },
  未来の出場: { enteredAt: now, exitedAt: now + 1 },
  未来の取消: { canceledAt: now + 1 },
})) {
  test(`バックアップは ${name} を拒否する`, () => {
    assert.equal(parseBackup(serializeBackup(board(overrides)), now).ok, false);
  });
}

test("バックアップの書き出しと読み込みが往復する", () => {
  const seed = createSeed(now);
  assert.deepEqual(parseBackup(serializeBackup(seed), now), ok(seed));
});

test("未来の日程が入ったバックアップを読み込める", () => {
  const data = board({ startAt: future, endAt: future + 60_000 });
  assert.deepEqual(parseBackup(serializeBackup(data), now), ok(data));
});

test("閉じた履歴が参照する区画が削除済みでも読み込める", () => {
  const data = board({ enteredAt: past, exitedAt: now, spaceId: "deleted" });
  assert.deepEqual(parseBackup(serializeBackup(data), now), ok(data));
});

test("開始・終了が接する連続利用を読み込める", () => {
  const data = board();
  data.permits.push({ ...basePermit, id: "second", startAt: future, endAt: future + 60_000 });
  assert.deepEqual(parseBackup(serializeBackup(data), now), ok(data));
});

test("バックアップ内で重複する区画を拒否する", () => {
  const data = board();
  data.permits.push({ ...basePermit, id: "second", plate: "港南 500 さ 55-55" });
  assert.match(parseBackup(serializeBackup(data), now).error, /区画/);
});

test("バックアップ内で重複する車両を拒否する", () => {
  const data = board();
  data.spaces.push({ ...baseSpace, id: "second", code: "A-02" });
  data.permits.push({
    ...basePermit,
    id: "second",
    spaceId: "second",
    spaceCode: "A-02",
    plate: "港南５００さ１２－３４",
  });
  assert.match(parseBackup(serializeBackup(data), now).error, /車両/);
});

test("JSON ファイル名には日本時間の日付が入る", () => {
  assert.equal(backupFilename(now), "parking-permit-board-2026-12-02.json");
});

test("保存領域の初回だけ既定データを書き込む", () => {
  const storage = memory();
  assert.deepEqual(readBoard(storage), { kind: "missing", raw: null });
  const result = initializeBoard(storage, () => board());
  assert.equal(result.kind, "ready");
  assert.equal(
    initializeBoard(storage, () => assert.fail("初期化が再実行されました")).raw,
    result.raw,
  );
});

for (const raw of ["", "{ invalid", JSON.stringify({ version: 1, spaces: [], permits: [{}] })]) {
  test(`初期化と通常編集は破損原文を保護する ${JSON.stringify(raw)}`, () => {
    const storage = memory();
    storage.setItem(STORAGE_KEY, raw);
    const result = initializeBoard(storage, () => assert.fail("破損時に初期化されました"));
    assert.equal(result.kind, "corrupt");
    assert.equal(result.raw, raw);
    assert.equal(commitBoard(storage, () => assert.fail("破損時に更新されました")).ok, false);
    assert.equal(storage.getItem(STORAGE_KEY), raw);
  });
}

test("空文字の破損原文も復旧時に別キーへ保存する", () => {
  const storage = memory();
  storage.setItem(STORAGE_KEY, "");
  const result = replaceBoard(storage, board(), readBoard(storage));
  assert.equal(result.ok, true);
  assert.equal(storage.getItem(RECOVERY_KEY), "");
  assert.equal(readBoard(storage).kind, "ready");
});

test("すでにある破損原文を上書きせず新旧を保管する", () => {
  const storage = memory();
  storage.setItem(RECOVERY_KEY, "first");
  storage.setItem(STORAGE_KEY, "second");
  assert.equal(replaceBoard(storage, board(), readBoard(storage)).ok, true);
  assert.equal(storage.getItem(RECOVERY_KEY), "first");
  assert.equal(storage.getItem(RECOVERY_KEY + ":1"), "second");
});

test("破損原文の保管に失敗した場合、元のキーは置き換えない", () => {
  const storage = memory();
  storage.setItem(STORAGE_KEY, "broken");
  const failing = {
    ...storage,
    setItem: () => {
      throw new Error("quota");
    },
  };
  assert.equal(replaceBoard(failing, board(), readBoard(storage)).ok, false);
  assert.equal(storage.getItem(STORAGE_KEY), "broken");
});

test("不正な置き換え内容は原文を上書きしない", () => {
  const storage = setup();
  const current = readBoard(storage);
  assert.equal(replaceBoard(storage, { ...board(), version: 2 }, current).ok, false);
  assert.equal(storage.getItem(STORAGE_KEY), current.raw);
});

test("端末時計が巻き戻っても保存済みの入場記録を読み込む", () => {
  const data = board({ enteredAt: now });
  const storage = setup(data);
  assert.equal(parseBackup(serializeBackup(data), now - 1).ok, false);
  assert.deepEqual(readBoard(storage).data, data);
  assert.equal(initializeBoard(storage, () => assert.fail()).kind, "ready");
});

test("時計の巻き戻りで再び有効になった区画削除済みの保存データを残す", () => {
  const data = board({ spaceId: "deleted" });
  const storage = setup(data);
  assert.equal(parseBackup(serializeBackup(data), now).ok, false);
  assert.deepEqual(readBoard(storage).data, data);
});

test("別タブで変更された許可を古いフォームが上書きしない", () => {
  const storage = setup();
  const opened = readBoard(storage).data.permits[0];
  assert.equal(commitBoard(storage, () => ok(board({ purpose: "別の目的" }))).ok, true);
  const rejected = commitBoard(storage, () => assert.fail(), { kind: "permit", value: opened });
  assert.match(rejected.error, /別のタブ/);
  assert.equal(readBoard(storage).data.permits[0].purpose, "別の目的");
});

test("別タブで変更された区画を古いフォームが上書きしない", () => {
  const storage = setup();
  const opened = readBoard(storage).data.spaces[0];
  assert.equal(commitBoard(storage, () => ok(board({}, { disabled: true }))).ok, true);
  const rejected = commitBoard(storage, () => assert.fail(), { kind: "space", value: opened });
  assert.match(rejected.error, /別のタブ/);
  assert.equal(readBoard(storage).data.spaces[0].disabled, true);
});

test("削除された区画を古いフォームが復活させない", () => {
  const storage = setup({ version: 1, spaces: [baseSpace], permits: [] });
  assert.equal(commitBoard(storage, () => ok({ version: 1, spaces: [], permits: [] })).ok, true);
  assert.equal(
    commitBoard(storage, () => assert.fail(), { kind: "space", value: baseSpace }).ok,
    false,
  );
});

test("別の項目だけが更新された場合、最新データに保存する", () => {
  const storage = setup();
  const opened = readBoard(storage).data.permits[0];
  commitBoard(storage, () => ok(board({}, { notes: "別タブの変更" })));
  const result = commitBoard(
    storage,
    (latest) =>
      ok({
        ...latest,
        permits: [{ ...latest.permits[0], purpose: "新しい目的" }],
      }),
    { kind: "permit", value: opened },
  );
  assert.equal(result.value.data.spaces[0].notes, "別タブの変更");
  assert.equal(result.value.data.permits[0].purpose, "新しい目的");
});

test("確認ダイアログを開いた後の更新をバックアップで上書きしない", () => {
  const storage = setup();
  const current = readBoard(storage);
  commitBoard(storage, () => ok(board({ visitor: "新しい来客" })));
  const result = replaceBoard(storage, board(), current);
  assert.equal(result.ok, false);
  assert.equal(readBoard(storage).data.permits[0].visitor, "新しい来客");
});

test("編集の直前に入った更新を検出して保存を拒否する", () => {
  const storage = setup();
  const result = commitBoard(storage, () => {
    storage.setItem(STORAGE_KEY, serializeBackup(board({ purpose: "競合した更新" })));
    return ok(board({ purpose: "先に開いた編集" }));
  });
  assert.equal(result.ok, false);
  assert.equal(readBoard(storage).data.permits[0].purpose, "競合した更新");
});

test("読み書きがブロックされた保存領域を区別する", () => {
  assert.equal(readBoard(null).kind, "unavailable");
  assert.equal(
    readBoard({
      getItem: () => {
        throw new Error("permission");
      },
    }).kind,
    "unavailable",
  );
  const storage = {
    ...memory(),
    setItem: () => {
      throw new Error("quota");
    },
  };
  assert.equal(initializeBoard(storage, () => board()).kind, "unavailable");
});

test("Web Locks がない環境でも操作を返す", async () => {
  assert.equal(await withBoardLock(() => "saved"), "saved");
});

for (const value of [
  "=1+1",
  "+1",
  "-1",
  "@SUM(A1)",
  "\t=1",
  "\rtext",
  "  =1",
  "＝1",
  "\u200b=1",
  "　＠SUM(A1)",
  "＋1",
]) {
  test(`CSV の危険な先頭文字を無効化する ${JSON.stringify(value)}`, () => {
    assert.equal(csvCell(value), `"'${value}"`);
  });
}

test("CSV のカンマ、改行、二重引用符を同一セルに保つ", () => {
  assert.equal(csvCell('見学,試乗\n"事前予約"'), '"見学,試乗\n""事前予約"""');
});

test("CSV は UTF-8 BOM と CRLF を持ち、許可の状態も記録する", () => {
  const data = board({ enteredAt: past });
  const csv = permitsCsv(data.permits, now);
  assert.equal(csv.codePointAt(0), 0xfeff);
  assert.equal(csv.split("\r\n").length, 3);
  assert.match(csv, /"入場中"/);
  assert.match(csv, /"2026-12-02 00:09"/);
});

test("CSV ファイル名は日本時間の日付で生成する", () => {
  assert.equal(permitsCsvFilename(now), "parking-permits-2026-12-02.csv");
});
