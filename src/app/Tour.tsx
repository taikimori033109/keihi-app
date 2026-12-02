// ============================================================
// ガイドツアー: 画面の下に案内を出し、「次へ」で会社・操作する人・画面を切り替えて、見てほしい部品を目立たせる
// ============================================================
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useApp } from './AppState'
import { TOUR_STEPS } from './tour-steps'
import { TourContext } from './tour-context'


const HIGHLIGHT = 'tour-highlight'

export function TourProvider({ children }: { children: ReactNode }) {
  const { switchTo } = useApp()
  const navigate = useNavigate()
  const [index, setIndex] = useState<number | null>(null)
  const step = index === null ? null : TOUR_STEPS[index]

  const go = useCallback((i: number | null) => {
    setIndex(i)
    if (i === null) return
    const s = TOUR_STEPS[i]
    if (s.employeeId) switchTo(s.companyId, s.employeeId)
    navigate(s.path)
  }, [navigate, switchTo])

  // 部品は画面の描画のあとに現れるので、少しのあいだ探し続ける
  useEffect(() => {
    if (!step) return
    let el: Element | null = null
    let tries = 0
    const timer = setInterval(() => {
      el = document.querySelector(`[data-tour="${step.target}"]`)
      if (el || ++tries > 20) {
        clearInterval(timer)
        if (el) {
          el.classList.add(HIGHLIGHT)
          el.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
        }
      }
    }, 50)
    return () => { clearInterval(timer); el?.classList.remove(HIGHLIGHT) }
  }, [step])

  const value = useMemo(() => ({ start: () => go(0) }), [go])
  return (
    <TourContext.Provider value={value}>
      {children}
      {step && index !== null && (
        <section role="dialog" aria-label="ガイドツアー" className="fixed inset-x-2 bottom-2 z-50 mx-auto max-w-xl rounded-2xl border border-indigo-100 bg-white/95 p-4 shadow-2xl shadow-indigo-900/20 ring-1 ring-indigo-500/10 backdrop-blur sm:bottom-4">
          <p className="text-xs font-medium text-indigo-600">ガイドツアー {index + 1} / {TOUR_STEPS.length}</p>
          <h2 className="mt-1 font-semibold text-slate-900">{step.title}</h2>
          <p className="mt-1 text-sm text-slate-700">{step.body}</p>
          <div className="mt-3 flex items-center gap-2">
            <button type="button" onClick={() => go(null)} className="mr-auto text-sm text-slate-500 hover:underline">ツアーを終える</button>
            {index > 0 && <button type="button" onClick={() => go(index - 1)} className="btn-secondary px-3 py-1.5">戻る</button>}
            {index < TOUR_STEPS.length - 1
              ? <button type="button" onClick={() => go(index + 1)} className="btn-primary px-3 py-1.5">次へ</button>
              : <button type="button" onClick={() => go(null)} className="btn-primary px-3 py-1.5">おわり</button>}
          </div>
        </section>
      )}
    </TourContext.Provider>
  )
}
