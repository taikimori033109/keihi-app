// ============================================================
// ホーム: いまの会社・操作する人、その人の件数、デモの機能と試し方、社員
// ============================================================
import { Link } from 'react-router'
import { rolesOf } from '@/domain/types'
import { gradeOf } from '@/domain/travel'
import { isMyTurn } from '@/domain/approval'
import { useApp } from '@/app/AppState'
import { useTour } from '@/app/tour-context'

/** 機能の紹介(色は機能ごと) */
const FEATURES: readonly { title: string; body: string; to: string; icon: string; tone: string }[] = [
  { title: '立替経費', body: '複数の明細・領収書の画像。インボイスの控除の判定と、金額で変わる承認経路', to: '/expenses', icon: '¥', tone: 'from-indigo-500 to-violet-500' },
  { title: '出張', body: '事前の申請と精算。旅費規程で日当・宿泊費を自動で計算し、概算との差も見せる', to: '/trips', icon: '✈', tone: 'from-sky-500 to-cyan-500' },
  { title: '法人カード', body: 'カード会社の CSV を取り込み、申請と自動で突合。未申請の明細から申請を作れる', to: '/cards', icon: '▭', tone: 'from-violet-500 to-fuchsia-500' },
  { title: '仕訳の CSV', body: '勘定科目のマスタと、freee・マネーフォワード・弥生の取り込み用の CSV', to: '/journal', icon: '≡', tone: 'from-emerald-500 to-teal-500' },
  { title: '電子帳簿保存法', body: '取引日・金額・取引先で検索。訂正の履歴を残し、申請したものは消せない', to: '/records', icon: '⌕', tone: 'from-amber-500 to-orange-500' },
  { title: '複数の会社', body: 'データは会社ごとに分かれる。会社を切り替えて、混ざらないことを確かめられる', to: '/', icon: '◫', tone: 'from-rose-500 to-pink-500' },
]

const STEPS = [
  '操作する人を「試験 太郎」にして、「立替経費」から申請します。明細は何件でも足せて、合計が 5 万円以上なら上長の上長(社長)の承認も入ります。',
  '「架空 花子」(上長)に切り替えて、「承認」から承認か差し戻しをします。',
  '「例示 三郎」(経理)に切り替えて、最後の確認をします。登録番号の有無で、控除できる税額が変わるのも見られます。',
  '「出張」から出張を申請し、承認されたら「精算する」。日当・宿泊費は旅費規程(役職の区分ごとの定額)で自動で入ります。',
  '「例示 三郎」(経理)の「法人カード」で、カードの明細と申請を自動で突合できます。カードを持つ「試験 太郎」は、まだ申請していない明細から申請を作れます。',
  '「例示 三郎」(経理)の「仕訳」で、承認済みの申請を freee・マネーフォワード・弥生の取り込み用の CSV に書き出せます。',
  '「電子帳簿」で、取引日・金額・取引先から取引を探せます。一度申請した申請は消せず、直したところは「訂正の履歴」に残ります。',
]

export default function HomePage() {
  const { view, me } = useApp()
  const { start } = useTour()
  const roles = rolesOf(me, view.employees)
  const mine = view.expenses.filter((x) => x.applicantId === me.id)
  const settled = new Set(view.expenses.flatMap((x) => (x.tripId ? [x.tripId] : [])))
  const stats = [
    { label: 'あなたの番(承認)', value: [...view.expenses, ...view.trips].filter((x) => isMyTurn(x, me, view.employees)).length, to: '/approvals', tone: 'text-indigo-600' },
    { label: '承認待ちの自分の申請', value: mine.filter((x) => x.status === 'pending').length, to: '/expenses', tone: 'text-amber-600' },
    { label: '差し戻された申請', value: mine.filter((x) => x.status === 'returned').length, to: '/expenses', tone: 'text-rose-600' },
    { label: '精算していない出張', value: view.trips.filter((t) => t.applicantId === me.id && t.status === 'approved' && !settled.has(t.id)).length, to: '/trips', tone: 'text-sky-600' },
  ]

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 p-6 text-white shadow-xl shadow-indigo-900/20 sm:p-8">
        <div aria-hidden className="pointer-events-none absolute -top-16 -right-10 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-20 left-10 h-48 w-48 rounded-full bg-sky-300/20 blur-2xl" />
        <div className="relative">
          <p className="text-sm font-medium text-indigo-100">経費精算のデモ</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">{view.company?.name}</h1>
          <p className="mt-2 text-sm text-indigo-50">
            {me.name}({me.title})として操作しています。役割: {roles.join('・')}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button type="button" onClick={start} className="rounded-full bg-white px-5 py-2 text-sm font-semibold text-indigo-700 shadow-lg shadow-indigo-900/20 transition hover:bg-indigo-50">ガイドツアーを始める</button>
            <p className="text-xs text-indigo-100">操作する人と画面を自動で切り替えながら、主な機能を順に案内します(初期データのままだと、案内どおりに見られます)。</p>
          </div>
        </div>
      </section>

      <section aria-label="あなたの件数" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} to={s.to} className="card group block p-4 transition hover:-translate-y-0.5 hover:shadow-md">
            <p className="text-xs text-slate-500">{s.label}</p>
            <p className={`mt-1 text-3xl font-bold tabular-nums ${s.tone}`}>{s.value}</p>
          </Link>
        ))}
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f) => (
          <Link key={f.title} to={f.to} className="card group block transition hover:-translate-y-0.5 hover:shadow-md">
            <span aria-hidden className={`grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br ${f.tone} text-lg font-bold text-white shadow-sm`}>{f.icon}</span>
            <h2 className="mt-3 font-semibold text-slate-900 group-hover:text-indigo-700">{f.title}</h2>
            <p className="mt-1 text-sm text-slate-600">{f.body}</p>
          </Link>
        ))}
      </section>

      <section className="card">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <span aria-hidden className="h-4 w-1 rounded-full bg-gradient-to-b from-indigo-500 to-violet-500" />
          試し方(株式会社ミホン商事)
        </h2>
        <ol className="mt-4 space-y-3 text-sm text-slate-600">
          {STEPS.map((text, i) => (
            <li key={i} className="flex gap-3">
              <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-xs font-bold text-white">{i + 1}</span>
              <span>{text}</span>
            </li>
          ))}
        </ol>
        <p className="mt-4 text-xs text-slate-500">データはこのブラウザの中にだけ保存されます。「データ」から書き出し・読み込み・初期データに戻すができます。サーバーは使いません。</p>
      </section>

      <section className="card">
        <h2 className="flex items-center gap-2 font-semibold text-slate-900">
          <span aria-hidden className="h-4 w-1 rounded-full bg-gradient-to-b from-indigo-500 to-violet-500" />
          社員
        </h2>
        <ul className="mt-3 divide-y divide-slate-100 text-sm">
          {view.employees.map((e) => {
            const manager = view.employees.find((x) => x.id === e.managerId)
            const isMe = e.id === me.id
            return (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="flex items-center gap-3">
                  <span aria-hidden className={`grid h-8 w-8 place-items-center rounded-full text-xs font-bold ${isMe ? 'bg-gradient-to-br from-indigo-500 to-violet-500 text-white' : 'bg-slate-100 text-slate-600'}`}>{e.name.slice(0, 1)}</span>
                  <span>
                    {e.name}<span className="ml-2 text-slate-500">{e.title}</span>
                    <span className="ml-2 text-xs text-slate-400">旅費: {gradeOf(view.company!.settings.travel, e.travelGradeId)?.label ?? '—'}</span>
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  {rolesOf(e, view.employees).map((r) => <span key={r} className="rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-700">{r}</span>)}
                  {manager && <span className="ml-1">上長: {manager.name}</span>}
                </span>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
