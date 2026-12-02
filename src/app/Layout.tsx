// ============================================================
// 全体の枠: 上部に「会社」と「操作する人」の切り替え(デモで承認の流れを 1 人でたどれるようにする)
// ============================================================
import { NavLink, Outlet } from 'react-router'
import { APP_NAME, APP_TAGLINE } from '@/app-info'
import { rolesOf } from '@/domain/types'
import { isMyTurn } from '@/domain/approval'
import { useApp } from './AppState'
import { useTour } from './tour-context'

const navClass = ({ isActive }: { isActive: boolean }) =>
  `whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition ${isActive
    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-sm shadow-indigo-500/30'
    : 'text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'}`

const selectCls = 'rounded-lg border border-white/25 bg-white/10 px-2 py-1.5 text-sm text-white backdrop-blur focus:border-white/60 focus:ring-white/20'

export default function Layout() {
  const { data, session, view, me, switchCompany, switchEmployee } = useApp()
  const { start } = useTour()
  const turns = [...view.expenses, ...view.trips].filter((x) => isMyTurn(x, me, view.employees)).length
  return (
    <div className="min-h-screen">
      <header className="relative overflow-hidden bg-gradient-to-r from-indigo-700 via-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-900/20">
        {/* 飾りの光 */}
        <div aria-hidden className="pointer-events-none absolute -top-24 right-10 h-56 w-56 rounded-full bg-fuchsia-400/30 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-28 left-1/3 h-56 w-56 rounded-full bg-sky-400/25 blur-3xl" />
        <div className="relative mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-4">
          <div className="mr-auto flex items-center gap-3">
            <span aria-hidden className="grid h-10 w-10 place-items-center rounded-xl bg-white/15 text-lg font-bold ring-1 ring-white/30 backdrop-blur">経</span>
            <div>
              <p className="text-lg font-bold tracking-tight">{APP_NAME}</p>
              <p className="text-xs text-indigo-100">{APP_TAGLINE}</p>
            </div>
          </div>
          <div data-tour="session-switch" className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2 text-sm">
              <span className="text-indigo-100">会社</span>
              <select aria-label="会社" value={session.companyId} onChange={(e) => switchCompany(e.target.value)} className={selectCls}>
                {data.companies.map((c) => <option key={c.id} value={c.id} className="text-slate-900">{c.name}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <span className="text-indigo-100">操作する人</span>
              <select aria-label="操作する人" value={me.id} onChange={(e) => switchEmployee(e.target.value)} className={selectCls}>
                {view.employees.map((e) => <option key={e.id} value={e.id} className="text-slate-900">{e.name}({rolesOf(e, view.employees).join('・')})</option>)}
              </select>
            </label>
          </div>
          <button type="button" onClick={start} className="rounded-full bg-white px-4 py-1.5 text-sm font-semibold text-indigo-700 shadow-sm transition hover:bg-indigo-50">ガイドツアー</button>
        </div>
      </header>
      <div className="sticky top-0 z-40 border-b border-slate-200/70 bg-white/80 backdrop-blur">
        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4 py-2">
          <NavLink to="/" end className={navClass}>ホーム</NavLink>
          <NavLink to="/expenses" className={navClass}>立替経費</NavLink>
          <NavLink to="/trips" className={navClass}>出張</NavLink>
          {(me.isAccounting || view.cards.some((c) => c.holderId === me.id)) && <NavLink to="/cards" className={navClass}>法人カード</NavLink>}
          <NavLink to="/approvals" className={navClass}>
            承認{turns > 0 && <span aria-label={`あなたの番 ${turns} 件`} className="ml-1.5 inline-grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-xs text-white ring-2 ring-white">{turns}</span>}
          </NavLink>
          {me.isAccounting && <NavLink to="/journal" className={navClass}>仕訳</NavLink>}
          {(me.isAccounting || me.isAdmin) && <NavLink to="/records" className={navClass}>電子帳簿</NavLink>}
          {me.isAdmin && <NavLink to="/settings" className={navClass}>会社の設定</NavLink>}
          <NavLink to="/data" className={navClass}>データ</NavLink>
        </nav>
      </div>
      <main className="mx-auto max-w-5xl px-4 pt-8 pb-48">
        <Outlet />
      </main>
    </div>
  )
}
