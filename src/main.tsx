import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

if (window.location.pathname === '/dashboard' || window.location.pathname === '/app') {
  const landingPage = document.getElementById('landing-page')
  const root = document.getElementById('root')

  if (!root || !landingPage) {
    throw new Error('Dashboard page containers are missing.')
  }

  landingPage.hidden = true
  root.hidden = false
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}
