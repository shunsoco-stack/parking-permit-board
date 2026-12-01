import { PageHeading, RouteLink } from "./ui";

export function AboutPanel() {
  return (
    <>
      <PageHeading title="このデモについて" />
      <section className="panel about-panel" aria-label="駐車場許可ボードについて">
        <h2>来客・業者の駐車場許可ボード</h2>
        <p>
          小さな事業所の受付・総務が、来客と業者の駐車許可を発行し、現在の空き区画や期限を確認するためのデモです。
        </p>
        <dl>
          <div>
            <dt>デモデータ</dt>
            <dd>
              デモ用の架空データです。事業所は「（架空）港南オフィス」で、来訪者・担当者・車両番号も架空です。
            </dd>
          </div>
          <div>
            <dt>保存先</dt>
            <dd>
              このブラウザの localStorage（<code>ppb:v1</code>）です。
              <RouteLink href="/backup">バックアップ</RouteLink>から JSON で書き出せます。
            </dd>
          </div>
          <div>
            <dt>利用日時</dt>
            <dd>すべて日本時間（JST）で表示します。</dd>
          </div>
          <div>
            <dt>作者</dt>
            <dd>きんじょー</dd>
          </div>
        </dl>
      </section>
    </>
  );
}
