import { createHashRouter, RouterProvider } from 'react-router'
import Layout from '@/app/Layout'
import HomePage from '@/pages/HomePage'
import DataPage from '@/pages/DataPage'

// GitHub Pages ではサーバーで経路を振り分けられないので、URL の # 以降で画面を切り替える
const router = createHashRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'data', element: <DataPage /> },
    ],
  },
])

export default function App() {
  return <RouterProvider router={router} />
}
