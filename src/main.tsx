import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './fontawesome-subset.css'
import './fonts.css'
import './index.css'
import App, { restoreLastGarden } from './App.tsx'
import { CustomScrollbars } from './CustomScrollbars.tsx'
import { OfflineBanner } from './OfflineBanner.tsx'
import { ErrorBoundary } from './ErrorBoundary.tsx'
import { CookieBanner } from './CookieBanner.tsx'
import { startAnalytics } from './analytics.ts'
import { startNavigation } from './navigation.ts'
import { restorePhotos } from './photoCache.ts'

// PWA: app-shell offline beschikbaar. Alleen in productie registreren, zodat
// de dev-server nooit oude bestanden uit de cache serveert.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // offline-ondersteuning is een extraatje; nooit de app blokkeren
    })
  })
}

startNavigation()
restoreLastGarden()
startAnalytics()

const root = document.getElementById('root')!

function start() {
  createRoot(root).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
      <CustomScrollbars />
      <OfflineBanner />
      <CookieBanner />
    </StrictMode>,
  )
  // Bij openen en verversen schuift de hele pagina in één keer zacht omhoog.
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    root.animate(
      [
        { opacity: 0, transform: 'translateY(16px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 500, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  }
}

// Eerst de bewaarde productfoto's klaarzetten, zodat ze in het eerste beeld
// staan. Nooit lang wachten: na 300 ms start de app hoe dan ook.
void Promise.race([
  restorePhotos(),
  new Promise<void>((resolve) => window.setTimeout(resolve, 300)),
]).then(start)
