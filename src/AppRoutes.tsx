import { ArrowLeft } from 'lucide-react'
import { useLayoutEffect } from 'react'
import type { ReactNode } from 'react'
import { Link, Route, Routes } from 'react-router'
import App from './App'
import EnginePage from './EnginePage'
import type { Session } from './session'

function Page({ title, children }: { title: string; children: ReactNode }) {
  useLayoutEffect(() => {
    document.title = `Web X0X · ${title}`
  }, [title])
  return children
}

function NotFound() {
  return (
    <main className="auxiliary">
      <header className="aux-header">
        <h1>找不到这个页面</h1>
        <Link className="button" to="/"><ArrowLeft aria-hidden="true" />返回鼓机</Link>
      </header>
    </main>
  )
}

export default function AppRoutes({ session, demo }: { session: Session; demo: Session }) {
  return (
    <Routes>
      <Route path="/" element={<Page title="步进鼓机"><App key="project" session={session} /></Page>}>
        <Route index element={<></>} />
        <Route path="studio/:tab" element={<></>} />
        <Route path="perform" element={<></>} />
        <Route path="track/:trackId" element={<></>} />
      </Route>
      <Route path="/euclidean-demo" element={<Page title="欧几里得示例"><App key="euclidean-demo" session={demo} example /></Page>}>
        <Route index element={<></>} />
        <Route path="studio/:tab" element={<></>} />
        <Route path="perform" element={<></>} />
        <Route path="track/:trackId" element={<></>} />
      </Route>
      <Route path="/engine" element={<Page title="引擎示例"><EnginePage /></Page>} />
      <Route path="*" element={<Page title="页面未找到"><NotFound /></Page>} />
    </Routes>
  )
}
