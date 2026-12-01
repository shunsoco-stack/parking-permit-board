import { formatJst, jstDate } from "./dates";
import { getPermitStatus } from "./permits";
import type { Permit, PermitStatus } from "./types";

const statusLabels: Record<PermitStatus, string> = {
  scheduled: "予定",
  parked: "入場中",
  departed: "出場済み",
  overdue: "超過",
  canceled: "取消",
};

const headers = [
  "車両番号",
  "来訪者",
  "種別",
  "担当者",
  "目的",
  "区画",
  "利用開始（JST）",
  "利用終了（JST）",
  "状態",
  "入場（JST）",
  "出場（JST）",
  "取消（JST）",
];

export function csvCell(value: string) {
  // Check after normalizing Unicode operators and ignoring leading whitespace/control characters.
  const formula = /^[\p{White_Space}\p{Cc}\p{Cf}]*[=+@-]/u.test(value.normalize("NFKC"));
  const leadingControl = /^[\u0000-\u001F\u007F]/.test(value);
  const text = formula || leadingControl ? `'${value}` : value;
  return `"${text.replaceAll('"', '""')}"`;
}

function optionalTime(time: number | null) {
  return time === null ? "" : formatJst(time);
}

export function permitsCsv(permits: Permit[], now: number) {
  const rows = permits.map((permit) => [
    permit.plate,
    permit.visitor,
    permit.kind === "visitor" ? "来客" : "業者",
    permit.host,
    permit.purpose,
    permit.spaceCode,
    formatJst(permit.startAt),
    formatJst(permit.endAt),
    statusLabels[getPermitStatus(permit, now)],
    optionalTime(permit.enteredAt),
    optionalTime(permit.exitedAt),
    optionalTime(permit.canceledAt),
  ]);

  return (
    "\uFEFF" + [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n"
  );
}

export function permitsCsvFilename(now: number) {
  return `parking-permits-${jstDate(now)}.csv`;
}
