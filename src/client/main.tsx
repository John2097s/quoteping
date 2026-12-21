import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './style.css'
import { RouterProvider } from './router'
import { SessionProvider } from './session'
import { ToastProvider } from './ui'
import { App } from './App'

const root = document.getElementById('root')
if (!root) throw new Error('QuotePing could not find the root element.')

createRoot(root).render(
  <StrictMode>
    <RouterProvider>
      <SessionProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </SessionProvider>
    </RouterProvider>
  </StrictMode>,
)
