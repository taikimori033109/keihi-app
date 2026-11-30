import { createHashRouter, RouterProvider } from 'react-router'
import Layout from '@/app/Layout'
import HomePage from '@/pages/HomePage'
import DataPage from '@/pages/DataPage'
import ExpensesPage from '@/pages/ExpensesPage'
import ExpenseFormPage from '@/pages/ExpenseFormPage'
import ExpenseDetailPage from '@/pages/ExpenseDetailPage'
import ApprovalsPage from '@/pages/ApprovalsPage'
import SettingsPage from '@/pages/SettingsPage'

// GitHub Pages ではサーバーで経路を振り分けられないので、URL の # 以降で画面を切り替える
const router = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'expenses', element: <ExpensesPage /> },
      { path: 'expenses/new', element: <ExpenseFormPage /> },
      { path: 'expenses/:id', element: <ExpenseDetailPage /> },
      { path: 'expenses/:id/edit', element: <ExpenseFormPage /> },
      { path: 'approvals', element: <ApprovalsPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'data', element: <DataPage /> },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
