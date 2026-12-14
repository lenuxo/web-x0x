import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import './index.css'
import AppRoutes from './AppRoutes'
import { openSession } from './session'
import { createEuclideanDemo } from './euclideanDemo'

const [personal, demo] = await Promise.all([
  openSession(),
  openSession('web-x0x-euclidean-demo-v1', createEuclideanDemo),
])
function disposeSession() {
  for (const { session, unsubscribe } of [personal, demo]) {
    void session.engine.dispose()
    unsubscribe()
  }
}
const close = (event: PageTransitionEvent) => {
  if (event.persisted) {
    personal.session.engine.stop()
    demo.session.engine.stop()
  } else disposeSession()
}
window.addEventListener('pagehide', close)
import.meta.hot?.dispose(() => {
  window.removeEventListener('pagehide', close)
  disposeSession()
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <AppRoutes session={personal.session} demo={demo.session} />
    </HashRouter>
  </StrictMode>,
)
