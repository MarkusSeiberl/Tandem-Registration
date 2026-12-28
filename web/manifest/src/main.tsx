import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// The manifest's faces, bundled so the app needs no network: Latin only.
// Barlow for all text, in every weight the app sets (700 is also what
// headings, <strong> and table heads get); Barlow Condensed for the tickets'
// large figures.
import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow/latin-700.css'
// Italic for the mail texts' *marked* words (richText).
import '@fontsource/barlow/latin-400-italic.css'
import '@fontsource/barlow-condensed/latin-600.css'
import '@fontsource/barlow-condensed/latin-700.css'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
