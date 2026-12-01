"use client";

import { formatJst, jstDate, jstTime } from "@/lib/dates";
import { getBoardOverview } from "@/lib/occupancy";
import { getPermitStatus } from "@/lib/permits";
import type { Permit } from "@/lib/types";
import { useBoard } from "./board-provider";
import { Empty, Loading, RouteLink, Status, kindLabels } from "./ui";

const stateLabels = {
  available: "空き",
  reserved: "到着待ち",
  parked: "入場中",
  overdue: "超過",
  disabled: "利用停止",
};

export function Dashboard() {
  const { now, snapshot } = useBoard();
  const overview =
    snapshot?.kind === "ready" && now !== null ? getBoardOverview(snapshot.data, now) : null;
  const spaceCodes = new Map(overview?.spaces.map(({ space }) => [space.id, space.code]));
  function spaceCode(permit: Permit) {
    return spaceCodes.get(permit.spaceId) ?? permit.spaceCode;
  }
  return (
    <div className="dashboard">
      <section className="dashboard-hero" aria-labelledby="dashboard-title">
        <div className="hero-decoration" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
        <div className="hero-copy">
          <p className="hero-date">
            {now === null ? "日本時間" : `${jstDate(now)}　${jstTime(now)} JST`}
          </p>
          <h1 id="dashboard-title">駐車場ボード</h1>
          <p>来客・業者の駐車許可と、区画の利用状況</p>
        </div>
        <RouteLink className="button hero-button" href="/permits/new">
          <span aria-hidden="true">＋</span> 許可を発行
        </RouteLink>
      </section>
      {overview && now !== null ? (
        <>
          <section className="metrics" aria-label="いま見るべきこと">
            <Metric tone="red" label="期限超過" count={overview.overdue.length} href="#overdue" />
            <Metric tone="amber" label="まもなく期限" count={overview.soon.length} href="#soon" />
            <Metric tone="blue" label="今日の許可" count={overview.today.length} href="#today" />
            <Metric
              tone="green"
              label="空き区画"
              count={overview.available.length}
              href="#vacancy"
              unit="区画"
            />
          </section>
          <div className="dashboard-columns">
            <section
              className="panel dashboard-panel"
              id="attention"
              aria-labelledby="attention-title"
            >
              <header className="section-heading">
                <h2 id="attention-title">対応が必要な許可</h2>
                <RouteLink href="/permits" className="text-link">
                  許可一覧
                </RouteLink>
              </header>
              <div className="attention-groups">
                <Attention
                  id="overdue"
                  title="期限超過"
                  tone="red"
                  items={overview.overdue}
                  now={now}
                  spaceCode={spaceCode}
                  emptyText="期限を超過した許可はありません。"
                />
                <Attention
                  id="soon"
                  title="まもなく期限"
                  tone="amber"
                  items={overview.soon}
                  now={now}
                  spaceCode={spaceCode}
                  emptyText="まもなく期限を迎える許可はありません。"
                />
              </div>
            </section>
            <section className="panel dashboard-panel" id="vacancy" aria-labelledby="vacancy-title">
              <header className="section-heading">
                <h2 id="vacancy-title">区画の利用状況</h2>
                <RouteLink href="/spaces" className="text-link">
                  区画マスタ
                </RouteLink>
              </header>
              <p className="section-summary">
                空き <strong>{overview.available.length}</strong> / {overview.spaces.length} 区画
                <span>利用停止 {overview.disabled.length} 区画</span>
              </p>
              {overview.spaces.length ? (
                <ul className="space-grid">
                  {overview.spaces.map(({ space, state }) => (
                    <li className={`space-tile space-${state}`} key={space.id}>
                      <strong>{space.code}</strong>
                      <small>{space.area}</small>
                      <span>
                        <i />
                        {stateLabels[state]}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>区画が登録されていません。</Empty>
              )}
            </section>
          </div>
          <section className="panel dashboard-panel" id="today" aria-labelledby="today-title">
            <header className="section-heading">
              <h2 id="today-title">今日の許可</h2>
              <RouteLink href="/permits" className="text-link">
                履歴を開く
              </RouteLink>
            </header>
            {overview.today.length ? (
              <div
                className="table-scroll"
                tabIndex={0}
                role="region"
                aria-labelledby="today-title"
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">区画</th>
                      <th scope="col">車両番号</th>
                      <th scope="col">来訪者</th>
                      <th scope="col">種別</th>
                      <th scope="col">利用予定</th>
                      <th scope="col">状態</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overview.today.map((permit) => (
                      <tr key={permit.id}>
                        <td>
                          <strong>{spaceCode(permit)}</strong>
                        </td>
                        <td>{permit.plate}</td>
                        <td>{permit.visitor}</td>
                        <td>{kindLabels[permit.kind]}</td>
                        <td>
                          {jstDate(permit.startAt) === jstDate(permit.endAt)
                            ? `${jstTime(permit.startAt)} ～ ${jstTime(permit.endAt)}`
                            : `${formatJst(permit.startAt)} ～ ${formatJst(permit.endAt)}`}
                        </td>
                        <td>
                          <Status status={getPermitStatus(permit, now)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>今日の有効な許可はありません。</Empty>
            )}
          </section>
        </>
      ) : (
        <div className="panel">
          <Loading ready={snapshot !== null} />
        </div>
      )}
    </div>
  );
}

function Metric({
  tone,
  label,
  count,
  href,
  unit = "件",
}: {
  tone: string;
  label: string;
  count: number;
  href: string;
  unit?: string;
}) {
  return (
    <a className={`panel metric metric-${tone}`} href={href}>
      <span className="metric-label">{label}</span>
      <span className="metric-number">
        <strong>{count}</strong> {unit}
      </span>
    </a>
  );
}

function Attention({
  id,
  title,
  tone,
  items,
  now,
  spaceCode,
  emptyText,
}: {
  id: string;
  title: string;
  tone: string;
  items: Permit[];
  now: number;
  spaceCode: (permit: Permit) => string;
  emptyText: string;
}) {
  return (
    <div className={`attention-group attention-${tone}`} id={id}>
      <h3>{title}</h3>
      {items.length ? (
        <ul>
          {items.map((permit) => {
            const overdue = permit.endAt <= now;
            const minutes = Math.max(1, Math.ceil(Math.abs(permit.endAt - now) / 60_000));
            const time =
              minutes >= 60
                ? `${Math.floor(minutes / 60)}時間${minutes % 60 ? `${minutes % 60}分` : ""}`
                : `${minutes}分`;
            return (
              <li key={permit.id}>
                <RouteLink href={`/permits#permit-${encodeURIComponent(permit.id)}`}>
                  <span>
                    <strong>
                      {spaceCode(permit)}　{permit.plate}
                    </strong>
                    <small>
                      {permit.visitor} · {permit.enteredAt === null ? "入場記録なし" : "入場中"} ·
                      終了 {jstTime(permit.endAt)}
                    </small>
                  </span>
                  <span className="attention-time">{overdue ? `${time}超過` : `残り${time}`}</span>
                </RouteLink>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="attention-empty">{emptyText}</p>
      )}
    </div>
  );
}
