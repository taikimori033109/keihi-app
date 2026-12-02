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
  `rounded-md px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`

export default function Layout() {
  const { data, session, view, me, switchCompany, switchEmployee } = useApp()
  const { start } = useTour()
  const turns = [...view.expenses, ...view.trips].filter((x) => isMyTurn(x, me, view.employees)).length
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
          <div className="mr-auto">
            <p className="text-lg font-bold text-slate-900">{APP_NAME}</p>
            <p className="text-xs text-slate-500">{APP_TAGLINE}</p>
          </div>
          <div data-tour="session-switch" className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <label className="flex items-center gap-2 text-sm">
            <span className="text-slate-500">会社</span>
            <select aria-label="会社" value={session.companyId} onChange={(e) => switchCompany(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5">
              {data.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-slate-500">操作する人</span>
            <select aria-label="操作する人" value={me.id} onChange={(e) => switchEmployee(e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1.5">
              {view.employees.map((e) => <option key={e.id} value={e.id}>{e.name}({rolesOf(e, view.employees).join('・')})</option>)}
            </select>
          </label>
          </div>
          <button type="button" onClick={start} className="rounded-md border border-sky-300 px-3 py-1.5 text-sm text-sky-800 hover:bg-sky-50">ガイドツアー</button>
        </div>
        <nav className="mx-auto flex max-w-5xl flex-wrap gap-1 px-4 pb-2">
          <NavLink to="/" end className={navClass}>ホーム</NavLink>
          <NavLink to="/expenses" className={navClass}>立替経費</NavLink>
          <NavLink to="/trips" className={navClass}>出張</NavLink>
          {(me.isAccounting || view.cards.some((c) => c.holderId === me.id)) && <NavLink to="/cards" className={navClass}>法人カード</NavLink>}
          <NavLink to="/approvals" className={navClass}>
            承認{turns > 0 && <span aria-label={`あなたの番 ${turns} 件`} className="ml-1.5 rounded-full bg-sky-600 px-1.5 py-0.5 text-xs text-white">{turns}</span>}
          </NavLink>
          {me.isAccounting && <NavLink to="/journal" className={navClass}>仕訳</NavLink>}
          {(me.isAccounting || me.isAdmin) && <NavLink to="/records" className={navClass}>電子帳簿</NavLink>}
          {me.isAdmin && <NavLink to="/settings" className={navClass}>会社の設定</NavLink>}
          <NavLink to="/data" className={navClass}>データ</NavLink>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 pt-6 pb-48">
        <Outlet />
      </main>
    </div>
  )
}
