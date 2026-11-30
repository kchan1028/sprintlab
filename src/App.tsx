import { useState } from 'react'
import { NavLink, Route, Routes } from 'react-router'
import { AppearanceSelect } from './components/AppearanceSelect'
import { ErrorBoundary } from './components/ErrorBoundary'
import { NotFound } from './components/NotFound'
import { SaveErrorBanner } from './components/SaveErrorBanner'
import { StorageError } from './components/StorageError'
import { DataPage } from './features/data/DataPage'
import { ProjectPage } from './features/projects/ProjectPage'
import { ProjectsPage } from './features/projects/ProjectsPage'
import { WorkItemPage } from './features/workItems/WorkItemPage'
import { loadData, resetData, type LoadResult } from './repository/storage'
import { AppDataProvider } from './state/AppDataProvider'
import { useAppData } from './state/useAppData'

function SaveStatus() {
  const { saveError } = useAppData()
  return saveError ? <SaveErrorBanner error={saveError} /> : null
}

function App() {
  const [loaded, setLoaded] = useState<LoadResult>(() => loadData())
  const [resetFailed, setResetFailed] = useState(false)

  function handleReset() {
    const result = resetData()
    setResetFailed(!result.ok)
    if (result.ok) setLoaded(loadData())
  }

  return (
    <main className="app">
      <header className="app-header">
        <div>
          <h1>
            <svg className="app-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <rect x="2" y="5" width="28" height="22" rx="5" stroke="currentColor" strokeWidth="1.5" />
              <path d="M8 11v10M13.3 11v6M18.7 11v10M24 11v6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            SprintLab
          </h1>
          <p>A small project and bug tracker for a solo developer.</p>
        </div>
        <div className="header-controls">
          {loaded.ok && (
            <nav aria-label="Main" className="main-nav">
              <NavLink to="/" end>
                Projects
              </NavLink>
              <NavLink to="/data">Your data</NavLink>
            </nav>
          )}
          <AppearanceSelect />
        </div>
      </header>
      {loaded.ok ? (
        <AppDataProvider initialData={loaded.data}>
          <SaveStatus />
          <ErrorBoundary>
            <Routes>
              <Route path="/" element={<ProjectsPage />} />
              <Route path="/projects/:projectId" element={<ProjectPage view="board" />} />
              <Route path="/projects/:projectId/sprints" element={<ProjectPage view="sprints" />} />
              <Route path="/projects/:projectId/issues/:itemId" element={<WorkItemPage />} />
              <Route path="/data" element={<DataPage />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </ErrorBoundary>
        </AppDataProvider>
      ) : (
        <StorageError error={loaded.error} raw={loaded.raw} onReset={handleReset} resetFailed={resetFailed} />
      )}
    </main>
  )
}

export default App
