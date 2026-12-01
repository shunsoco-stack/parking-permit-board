import { DAY, jstDate, MINUTE, parseJst } from "./dates";
import type { BoardData, Permit, Space } from "./types";

const spaces: Space[] = [
  { id: "visitor-access", code: "A-01", area: "来客用", notes: "正面玄関の近く", disabled: false },
  { id: "visitor-east", code: "A-02", area: "来客用", notes: "東側の壁沿い", disabled: false },
  { id: "visitor-side", code: "A-03", area: "来客用", notes: "", disabled: false },
  { id: "visitor-north", code: "A-05", area: "来客用", notes: "北門から進入", disabled: false },
  { id: "loading-short", code: "B-01", area: "業者用", notes: "荷下ろし口の前", disabled: false },
  { id: "loading-deep", code: "B-02", area: "業者用", notes: "奥行きに余裕あり", disabled: false },
  { id: "paving", code: "B-04", area: "業者用", notes: "舗装の補修中", disabled: true },
];

type PermitDetails = Pick<Permit, "id" | "plate" | "visitor" | "kind" | "host" | "purpose">;

export function createSeed(now: number): BoardData {
  const minute = Math.floor(now / MINUTE) * MINUTE;

  function record(
    details: PermitDetails,
    space: Space,
    startAt: number,
    endAt: number,
    log: Partial<Pick<Permit, "enteredAt" | "exitedAt" | "canceledAt">> = {},
  ): Permit {
    return {
      ...details,
      spaceId: space.id,
      spaceCode: space.code,
      startAt,
      endAt,
      enteredAt: null,
      exitedAt: null,
      canceledAt: null,
      ...log,
    };
  }

  function relative(offset: number) {
    return minute + offset * MINUTE;
  }

  function previous(days: number, time: string) {
    const timestamp = parseJst(jstDate(now - days * DAY), time);
    if (timestamp === null) throw new Error("Invalid seed date");
    return timestamp;
  }

  const permits = [
    record(
      {
        id: "refit",
        plate: "架空湾 310 そ 14-27",
        visitor: "設備点検担当",
        kind: "vendor",
        host: "施設担当",
        purpose: "空調フィルターの交換",
      },
      spaces[4],
      relative(-94),
      relative(17),
      { enteredAt: relative(-83) },
    ),
    record(
      {
        id: "planning",
        plate: "見本町 520 つ 62-04",
        visitor: "来客・田辺",
        kind: "visitor",
        host: "企画担当",
        purpose: "展示パネルの打ち合わせ",
      },
      spaces[0],
      relative(-14),
      relative(58),
      { enteredAt: relative(-9) },
    ),
    record(
      {
        id: "delivery",
        plate: "サンプル 840 み 27-96",
        visitor: "配送担当",
        kind: "vendor",
        host: "倉庫担当",
        purpose: "備品の搬入",
      },
      spaces[5],
      relative(-5),
      relative(45),
    ),
    record(
      {
        id: "return",
        plate: "架空湾 330 ゆ 73-15",
        visitor: "来客・小野",
        kind: "visitor",
        host: "総務担当",
        purpose: "サンプル品の返却",
      },
      spaces[2],
      relative(-118),
      relative(-24),
      { enteredAt: relative(-111) },
    ),
    record(
      {
        id: "demo",
        plate: "見本町 584 は 31-82",
        visitor: "来客・藤田",
        kind: "visitor",
        host: "営業担当",
        purpose: "什器サンプルの確認",
      },
      spaces[1],
      relative(47),
      relative(96),
    ),
    record(
      {
        id: "network",
        plate: "架空湾 440 れ 10-67",
        visitor: "保守作業担当",
        kind: "vendor",
        host: "情報担当",
        purpose: "回線機器の動作確認",
      },
      spaces[4],
      previous(2, "10:15"),
      previous(2, "11:45"),
      { enteredAt: previous(2, "10:22"), exitedAt: previous(2, "11:08") },
    ),
    record(
      {
        id: "catalog",
        plate: "サンプル 501 こ 94-38",
        visitor: "来客・三浦",
        kind: "visitor",
        host: "広報担当",
        purpose: "カタログの校正確認",
      },
      spaces[3],
      previous(4, "14:10"),
      previous(4, "15:40"),
      { enteredAt: previous(4, "14:13"), exitedAt: previous(4, "15:21") },
    ),
    record(
      {
        id: "meter",
        plate: "見本町 721 て 58-06",
        visitor: "検針担当",
        kind: "vendor",
        host: "施設担当",
        purpose: "定期検針の日程変更",
      },
      spaces[5],
      previous(3, "09:30"),
      previous(3, "10:10"),
      { canceledAt: previous(3, "08:50") },
    ),
  ];

  return { version: 1, spaces: spaces.map((space) => ({ ...space })), permits };
}
