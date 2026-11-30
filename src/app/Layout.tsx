// ============================================================
// 全体の枠: 上部に「会社」と「操作する人」の切り替え(デモで承認の流れを 1 人でたどれるようにする)
// ============================================================
import { NavLink, Outlet } from 'react-router'
import { APP_NAME, APP_TAGLINE } from '@/app-info'
import { rolesOf } from '@/domain/types'
import { useApp } from './AppState'

const navClass = ({ isActive }: { isActive: boolean }) =>
  `rounded-md px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`

export default function Layout() {
  const { data, session, view, me, switchCompany, switchEmployee } = useApp()
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
          <div className="mr-auto">
            <p className="text-lg font-bold text-slate-900">{APP_NAME}</p>
            <p className="text-xs text-slate-500">{APP_TAGLINE}</p>
          </div>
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
        <nav className="mx-auto flex max-w-5xl gap-1 px-4 pb-2">
          <NavLink to="/" end className={navClass}>ホーム</NavLink>
          <NavLink to="/data" className={navClass}>データ</NavLink>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}
