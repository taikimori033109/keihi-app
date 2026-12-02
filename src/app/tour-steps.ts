// ============================================================
// ガイドツアーの手順(デモの流れを 1 人でたどる)
//   手順ごとに、会社・操作する人・画面を切り替え、見てほしい部品(data-tour の名前)を目立たせる
//   初期データの申請 ID を使うので、「データ」から初期データに戻すと案内どおりに見られる
// ============================================================

export interface TourStep {
  title: string
  body: string
  /** 開く画面(# 以降のパス) */
  path: string
  companyId: string
  /** 操作する人。null なら切り替えない */
  employeeId: string | null
  /** 目立たせる部品(data-tour の値)。見つからなければ目立たせないだけ */
  target: string
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    title: 'このデモについて', path: '/', companyId: 'c-mihon', employeeId: 'e-m-ceo', target: 'session-switch',
    body: '架空の会社の経費精算を、ブラウザだけで試せます。上の「会社」と「操作する人」を切り替えると、申請者・上長・経理の立場で同じ申請をたどれます。このツアーでは自動で切り替えます。',
  },
  {
    title: '立替経費を申請する(申請者)', path: '/expenses/new', companyId: 'c-mihon', employeeId: 'e-m-sales-1', target: 'expense-lines',
    body: '領収書 1 枚ごとに明細を入れます。登録番号の有無から「控除できる消費税額」が、合計金額から「承認経路」がその場で出ます。法人カードで払った明細は「支払い方法」で選びます。',
  },
  {
    title: '金額で変わる承認経路(上長の上長)', path: '/expenses/x-m-002', companyId: 'c-mihon', employeeId: 'e-m-ceo', target: 'approval-route',
    body: '5 万円以上の会食なので、上長のあとに上長の上長(社長)の承認が入ります。いまは社長の番です。承認・差し戻し(理由が必須)ができます。',
  },
  {
    title: '出張の申請と精算', path: '/trips/t-m-001', companyId: 'c-mihon', employeeId: 'e-m-sales-1', target: 'trip-settlement',
    body: '出張は先に申請し、承認されたら精算します。日当・宿泊費は旅費規程(役職の区分ごとの定額)で自動で入り、概算との差も見られます。',
  },
  {
    title: '法人カードの突合(経理)', path: '/cards', companyId: 'c-mihon', employeeId: 'e-m-acc', target: 'card-reconcile',
    body: 'カード会社の CSV を取り込み、申請と自動で突合します(同じ金額・日付の差 3 日以内)。「自動で突合」を押してみてください。迷うものは手で結びます。',
  },
  {
    title: '仕訳の CSV(経理)', path: '/journal', companyId: 'c-mihon', employeeId: 'e-m-acc', target: 'journal-settings',
    body: '承認済みの申請を、freee・マネーフォワード・弥生の取り込み用の CSV にします。期間を 2026/11 にして、ソフトを切り替えると、経過措置の税区分の書き方が変わります。',
  },
  {
    title: '電子帳簿の検索(経理)', path: '/records', companyId: 'c-mihon', employeeId: 'e-m-acc', target: 'records-search',
    body: '取引日・金額・取引先で、保存している取引を探せます(電子帳簿保存法の検索の要件)。',
  },
  {
    title: '訂正の履歴と削除の防止', path: '/expenses/x-m-003', companyId: 'c-mihon', employeeId: 'e-m-acc', target: 'revisions',
    body: '一度申請した申請は消せません。直したところは「誰が・いつ・何を」が残り、外した領収書の画像も残ります。',
  },
  {
    title: '会社ごとにデータが分かれる', path: '/', companyId: 'c-sample', employeeId: 'e-s-rep', target: 'session-switch',
    body: 'もう 1 社(サンプル工房)に切り替えました。社員も申請も別です。代表が経理を兼ねる小さな会社では、経理の確認を代表が自分で行います。',
  },
  {
    title: 'データを戻す', path: '/data', companyId: 'c-mihon', employeeId: 'e-m-ceo', target: 'data-reset',
    body: 'データはこのブラウザの中にだけ保存されます。書き出し・読み込みや、初期データに戻すことができます。ツアーはここまでです。',
  },
]
