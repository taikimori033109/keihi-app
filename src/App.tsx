import { createHashRouter, RouterProvider } from 'react-router'
import Layout from '@/app/Layout'
import { TourProvider } from '@/app/Tour'
import HomePage from '@/pages/HomePage'
import DataPage from '@/pages/DataPage'
import ExpensesPage from '@/pages/ExpensesPage'
import ExpenseFormPage from '@/pages/ExpenseFormPage'
import ExpenseDetailPage from '@/pages/ExpenseDetailPage'
import ApprovalsPage from '@/pages/ApprovalsPage'
import SettingsPage from '@/pages/SettingsPage'
import TripsPage from '@/pages/TripsPage'
import TripFormPage from '@/pages/TripFormPage'
import TripDetailPage from '@/pages/TripDetailPage'
import CardsPage from '@/pages/CardsPage'
import JournalPage from '@/pages/JournalPage'
import RecordsPage from '@/pages/RecordsPage'

// GitHub Pages ではサーバーで経路を振り分けられないので、URL の # 以降で画面を切り替える
const router = createHashRouter([
  {
    path: '/',
    element: <TourProvider><Layout /></TourProvider>,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'expenses', element: <ExpensesPage /> },
      { path: 'expenses/new', element: <ExpenseFormPage /> },
      { path: 'expenses/:id', element: <ExpenseDetailPage /> },
      { path: 'expenses/:id/edit', element: <ExpenseFormPage /> },
      { path: 'trips', element: <TripsPage /> },
      { path: 'trips/new', element: <TripFormPage /> },
      { path: 'trips/:id', element: <TripDetailPage /> },
      { path: 'trips/:id/edit', element: <TripFormPage /> },
      { path: 'cards', element: <CardsPage /> },
      { path: 'journal', element: <JournalPage /> },
      { path: 'records', element: <RecordsPage /> },
      { path: 'approvals', element: <ApprovalsPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'data', element: <DataPage /> },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
