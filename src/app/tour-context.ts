// ガイドツアーを始める関数を、画面のどこからでも使えるようにする(中身は Tour.tsx)
import { createContext, useContext } from 'react'

export interface TourState { start(): void }
export const TourContext = createContext<TourState>({ start: () => {} })
export const useTour = () => useContext(TourContext)
