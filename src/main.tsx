import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './lib/theme'
import App from './App.tsx'
import { setupPwa } from './pwa'
import { applyLargeText, getLargeText } from './lib/textSize'

setupPwa()
applyLargeText(getLargeText())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
