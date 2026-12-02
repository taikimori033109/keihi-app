// ============================================================
// ホーム: デモの説明と、いまの会社・操作する人
// ============================================================
import { rolesOf } from '@/domain/types'
import { gradeOf } from '@/domain/travel'
import { useApp } from '@/app/AppState'
import { useTour } from '@/app/tour-context'

export default function HomePage() {
  const { view, me } = useApp()
  const { start } = useTour()
  const roles = rolesOf(me, view.employees)
  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h1 className="text-xl font-bold text-slate-900">{view.company?.name}</h1>
        <p className="mt-1 text-sm text-slate-600">
          {me.name}({me.title})として操作しています。役割: {roles.join('・')}
        </p>
      </section>
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900">このデモについて</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>架空の会社 2 社の経費精算を、ブラウザだけで試せます。サーバーは使いません。</li>
          <li>上の「操作する人」を切り替えると、申請者・上長・経理の立場で同じ申請をたどれます。</li>
          <li>データはこのブラウザの中にだけ保存されます。「データ」から書き出し・読み込み・初期データに戻すができます。</li>
        </ul>
      </section>
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">試し方(株式会社ミホン商事)</h2>
          <button type="button" onClick={start} className="rounded-md bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-600">ガイドツアーを始める</button>
        </div>
        <p className="mt-1 text-xs text-slate-500">ツアーは、操作する人と画面を自動で切り替えながら、主な機能を順に案内します(初期データのままだと、案内どおりに見られます)。</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-600">
          <li>操作する人を「試験 太郎」にして、「立替経費」から申請します。明細は何件でも足せて、合計が 5 万円以上なら上長の上長(社長)の承認も入ります。</li>
          <li>「架空 花子」(上長)に切り替えて、「承認」から承認か差し戻しをします。</li>
          <li>「例示 三郎」(経理)に切り替えて、最後の確認をします。登録番号の有無で、控除できる税額が変わるのも見られます。</li>
          <li>「出張」から出張を申請し、承認されたら「精算する」。日当・宿泊費は旅費規程(役職の区分ごとの定額)で自動で入ります。</li>
          <li>「例示 三郎」(経理)の「法人カード」で、カードの明細と申請を自動で突合できます。カードを持つ「試験 太郎」は、まだ申請していない明細から申請を作れます。</li>
          <li>「例示 三郎」(経理)の「仕訳」で、承認済みの申請を freee・マネーフォワード・弥生の取り込み用の CSV に書き出せます。</li>
          <li>「電子帳簿」で、取引日・金額・取引先から取引を探せます。一度申請した申請は消せず、直したところは「訂正の履歴」に残ります。</li>
        </ol>
      </section>
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900">社員</h2>
        <ul className="mt-2 divide-y divide-slate-100 text-sm">
          {view.employees.map((e) => {
            const manager = view.employees.find((x) => x.id === e.managerId)
            return (
              <li key={e.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{e.name}<span className="ml-2 text-slate-500">{e.title}</span><span className="ml-2 text-xs text-slate-400">旅費: {gradeOf(view.company!.settings.travel, e.travelGradeId)?.label ?? '—'}</span></span>
                <span className="text-slate-500">{rolesOf(e, view.employees).join('・')}{manager ? ` / 上長: ${manager.name}` : ''}</span>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
