import { useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate, useParams } from 'react-router'
import { projectFootprint } from '../../domain/deletion'
import { backupFilename, downloadText } from '../../lib/download'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { useFocusReturn } from '../../lib/useFocusReturn'
import { useAppData } from '../../state/useAppData'
import { DraftStoriesSection } from '../drafts/DraftStoriesSection'
import { SprintsSection } from '../sprints/SprintsSection'
import { WorkItemsSection } from '../workItems/WorkItemsSection'
import { DeleteProjectPanel } from './DeleteProjectPanel'

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`
}

export function ProjectPage({ view }: { view: 'board' | 'sprints' }) {
  const { projectId } = useParams()
  const { data, dispatch } = useAppData()
  const { search } = useLocation()
  const navigate = useNavigate()
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  // True between confirming a delete and the navigation away finishing.
  const [deleted, setDeleted] = useState(false)
  const { returnTo, focusTarget } = useFocusReturn()
  const project = data.projects.find((p) => p.id === projectId)
  const heading = useRef<HTMLHeadingElement>(null)
  const sprintsView = view === 'sprints'
  useDocumentTitle(project ? `${sprintsView ? 'Sprints' : 'Board'} · ${project.name}` : deleted ? 'Projects' : 'Project not found')
  useLayoutEffect(() => {
    heading.current?.focus()
  }, [projectId, view])

  // Navigation is applied as a transition, so the delete can render first; show nothing meanwhile.
  if (!project && deleted) return null

  if (!project) {
    return (
      <section aria-labelledby="not-found-heading">
        <h2 id="not-found-heading">Project not found</h2>
        <p>It may have been deleted, or the link is wrong.</p>
        <Link to="/">Back to all projects</Link>
      </section>
    )
  }

  const boardPath = `/projects/${encodeURIComponent(project.id)}`
  const footprint = projectFootprint(data, project.id)

  function handleDelete() {
    if (!project) return
    const message = `Deleted “${project.name}” with ${plural(footprint.workItems, 'work item', 'work items')} and ${plural(footprint.sprints, 'sprint', 'sprints')}.`
    setDeleted(true)
    navigate('/', { state: { announcement: message } })
    dispatch({ type: 'project/deleted', projectId: project.id })
  }

  function cancelDelete() {
    returnTo('delete')
    setConfirmingDelete(false)
  }

  return (
    <>
      <nav aria-label="Breadcrumb">
        <Link to="/">All projects</Link>
      </nav>
      <header className="project-header">
        <div className="section-header">
          <h2 ref={heading} tabIndex={-1}>{project.name}</h2>
        </div>
        {project.description && <p>{project.description}</p>}
        <nav aria-label="Project" className="project-nav">
          <NavLink to={{ pathname: boardPath, search }} end>Board</NavLink>
          <NavLink to={{ pathname: `${boardPath}/sprints`, search }}>Sprints</NavLink>
        </nav>
      </header>
      {sprintsView ? (
        <SprintsSection key={project.id} project={project} boardPath={boardPath} />
      ) : (
        <>
          <WorkItemsSection key={project.id} project={project} />
          <DraftStoriesSection project={project} />
          <section className="project-management" aria-label="Project settings">
            <h2>Project settings</h2>
            {!confirmingDelete && (
              <button type="button" ref={focusTarget('delete')} onClick={() => setConfirmingDelete(true)}>
                Delete project
              </button>
            )}
            {confirmingDelete && (
              <DeleteProjectPanel
                project={project}
                footprint={footprint}
                onDownload={() => downloadText(backupFilename(), JSON.stringify(data, null, 2))}
                onConfirm={handleDelete}
                onCancel={cancelDelete}
              />
            )}
          </section>
        </>
      )}
    </>
  )
}
