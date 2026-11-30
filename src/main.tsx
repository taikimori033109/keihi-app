import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AppStateProvider } from '@/app/AppState'
import { createIndexedDbRepository } from '@/data/repository'

const repo = createIndexedDbRepository()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppStateProvider repo={repo}>
      <App />
    </AppStateProvider>
  </StrictMode>,
)
