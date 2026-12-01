import { useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { createProject, updateProject, type ProjectInput } from '../../domain/project'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { useFocusReturn } from '../../lib/useFocusReturn'
import { useAppData } from '../../state/useAppData'
import { JiraImportSection } from '../data/JiraImportSection'
import { useAddDemo } from '../data/useAddDemo'
import { WorkProgress } from '../../components/WorkProgress'
import { ProjectForm } from './ProjectForm'

type Editing = { mode: 'none' } | { mode: 'create' } | { mode: 'edit'; projectId: string }

function now() {
  return new Date().toISOString()
}

export function ProjectsPage() {
  const { data, dispatch } = useAppData()
  const [editing, setEditing] = useState<Editing>({ mode: 'none' })
  const [importOpen, setImportOpen] = useState(false)
  const [importStatus, setImportStatus] = useState<string | null>(null)
  const { returnTo, focusTarget } = useFocusReturn()
  const addDemo = useAddDemo()
  useDocumentTitle('Projects')
  const location = useLocation()
  // Set by a page that sent the user here after a change, e.g. deleting a project.
  const announcement = (location.state as { announcement?: string } | null)?.announcement
  // Focus the announcement once per navigation, not on every re-render.
  const announcedFor = useRef<string | null>(null)

  /** Closes the form and sends focus back to the button that opened it. */
  const close = () => {
    returnTo(editing.mode === 'edit' ? `edit-${editing.projectId}` : 'new')
    setEditing({ mode: 'none' })
  }

  function handleCreate(input: ProjectInput) {
    dispatch({ type: 'project/created', project: createProject(input, crypto.randomUUID(), now()) })
    close()
  }

  function handleUpdate(projectId: string, input: ProjectInput) {
    const project = data.projects.find((p) => p.id === projectId)
    if (project) dispatch({ type: 'project/updated', project: updateProject(project, input, now()) })
    close()
  }

  return (
    <section aria-labelledby="projects-heading" className="projects-page">
      <div className="section-header">
        <h2 id="projects-heading">Projects</h2>
        {editing.mode === 'none' && (
          <div className="header-actions">
            <button
              type="button"
              aria-expanded={importOpen}
              aria-controls="jira-import"
              onClick={() => setImportOpen((open) => !open)}
            >
              Import from Jira
            </button>
            <button
              type="button"
              className="button-primary"
              ref={focusTarget('new')}
              onClick={() => {
                setImportOpen(false)
                setEditing({ mode: 'create' })
              }}
            >
              New project
            </button>
          </div>
        )}
      </div>

      {data.projects.length > 0 && <p className="page-intro">Choose a project to pick up where you left off.</p>}

      {editing.mode === 'none' && importOpen && (
        <JiraImportSection announce={setImportStatus} confirmation={importStatus} projectLink={false} />
      )}

      {announcement && (
        <p
          className="announcement"
          role="status"
          tabIndex={-1}
          ref={(el) => {
            if (el && announcedFor.current !== location.key) {
              announcedFor.current = location.key
              el.focus()
            }
          }}
        >
          {announcement}
        </p>
      )}

      {editing.mode === 'create' && (
        <ProjectForm title="New project" submitLabel="Create project" onSubmit={handleCreate} onCancel={close} />
      )}

      {data.projects.length === 0 ? (
        editing.mode !== 'create' && (
          <div className="empty-state projects-empty">
            <p>No projects yet.</p>
            <p>
              Create one, or{' '}
              <button type="button" className="link-button" onClick={addDemo}>
                add a demo project
              </button>{' '}
              to explore with sample sprints and work items.
            </p>
          </div>
        )
      ) : (
        <ul className="project-list">
          {data.projects.map((project) => {
            const items = data.workItems.filter((item) => item.projectId === project.id)
            const active = data.sprints.find((sprint) => sprint.projectId === project.id && sprint.state === 'active')
            return editing.mode === 'edit' && editing.projectId === project.id ? (
              <li key={project.id}>
                <ProjectForm
                  title={`Edit ${project.name}`}
                  submitLabel="Save changes"
                  initial={{ name: project.name, description: project.description }}
                  onSubmit={(input) => handleUpdate(project.id, input)}
                  onCancel={close}
                />
              </li>
            ) : (
              <li key={project.id} className="project-row">
                <div className="project-overview">
                  <h3>
                    <Link to={`/projects/${project.id}`}>{project.name}</Link>
                  </h3>
                  <p className="project-context">
                    {active ? <><span className="state state-active">Active sprint</span> {active.name}</> : 'No active sprint'}
                  </p>
                  {project.description && <p className="project-description">{project.description}</p>}
                  <WorkProgress items={items} customStatuses={project.customStatuses} label="Project work" context={project.name} compact />
                </div>
                {editing.mode === 'none' && (
                  <button
                    type="button"
                    ref={focusTarget(`edit-${project.id}`)}
                    aria-label={`Edit ${project.name}`}
                    onClick={() => setEditing({ mode: 'edit', projectId: project.id })}
                  >
                    Edit
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
