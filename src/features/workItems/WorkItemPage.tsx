import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { PRIORITY_LABELS, projectStatuses, statusLabel, TYPE_LABELS, moveWorkItem, toWorkItemInput, updateWorkItem } from '../../domain/workItem'
import { assignWorkItem, assignableSprints } from '../../domain/planning'
import { SPRINT_STATE_LABELS, sortSprints } from '../../domain/sprint'
import { storyAssigneeName, storyDocument, storyExportFilename } from '../../domain/storyExport'
import { downloadBlob } from '../../lib/download'
import { storyPdfBlob, unprintableCharacters } from '../../lib/storyPdf'
import type { Status, WorkItem } from '../../domain/types'
import { useDocumentTitle } from '../../lib/useDocumentTitle'
import { useFocusReturn } from '../../lib/useFocusReturn'
import { useAppData } from '../../state/useAppData'
import { WorkItemForm } from './WorkItemForm'

function currentTimestamp(): string {
  return new Date().toISOString()
}

export function WorkItemPage() {
  const { projectId, itemId } = useParams()
  const { search } = useLocation()
  const { data, dispatch } = useAppData()
  const [editing, setEditing] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const [actionError, setActionError] = useState<string | null>(null)
  const exporting = useRef(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const { returnTo, focusTarget } = useFocusReturn()
  const project = data.projects.find((candidate) => candidate.id === projectId)
  const item = data.workItems.find((candidate) => candidate.id === itemId && candidate.projectId === projectId)
  const back = project ? `/projects/${encodeURIComponent(project.id)}${search}` : '/'
  const backLabel = new URLSearchParams(search).get('view') === 'list' ? 'Back to list' : 'Back to board'
  useDocumentTitle(item?.title ?? 'Issue not found')

  useLayoutEffect(() => {
    headingRef.current?.focus()
  }, [itemId])

  if (!project || !item) {
    return (
      <section>
        <h2 ref={headingRef} tabIndex={-1}>Issue not found</h2>
        <Link to={back}>{project ? backLabel : 'All projects'}</Link>
      </section>
    )
  }

  const assignees = data.assignees ?? []
  const sprints = sortSprints(data.sprints.filter((candidate) => candidate.projectId === project.id))
  const sprint = sprints.find((candidate) => candidate.id === item.sprintId)
  const assignee = assignees.find((candidate) => candidate.id === item.assigneeId)

  function finishEdit() {
    returnTo('edit-issue')
    setEditing(false)
  }

  function changeSprint(item: WorkItem, sprintId: string) {
    const target = sprints.find((candidate) => candidate.id === sprintId) ?? null
    const result = assignWorkItem(item, target, currentTimestamp())
    if (!result.ok) {
      setActionError(result.reason)
      return
    }
    setActionError(null)
    if (result.item !== item) dispatch({ type: 'workItem/updated', workItem: result.item })
  }

  async function handleExport() {
    if (!item || !project || exporting.current) return
    const assigneeName = storyAssigneeName(item, assignees)
    const sprintName = sprints.find((s) => s.id === item.sprintId)?.name ?? null
    const story = storyDocument(item, { assigneeName, projectName: project.name, sprintName, customStatuses: project.customStatuses })
    const filename = storyExportFilename(item, assigneeName)
    exporting.current = true
    setActionError(null)
    setAnnouncement(`Preparing the PDF for “${item.title}”…`)
    let blob: Blob
    try {
      blob = await storyPdfBlob(story)
    } catch {
      setAnnouncement('')
      setActionError(`Couldn’t create the PDF for “${item.title}”. Check your connection and try again.`)
      return
    } finally {
      exporting.current = false
    }
    downloadBlob(filename, blob)
    const missing = unprintableCharacters(story)
    setAnnouncement(
      missing.length
        ? `Exported ${filename}. The PDF font can’t show ${missing.slice(0, 8).join(' ')}${missing.length > 8 ? ' and others' : ''}, so they appear blank.`
        : `Exported ${filename}.`,
    )
  }

  return (
    <section className="issue-page" aria-labelledby="issue-page-heading">
      <nav aria-label="Breadcrumb"><Link to={back}>{backLabel}</Link></nav>
      <header className="issue-page-header">
        <p className="item-meta">{project.name}{item.jiraIssueKey && ` · ${item.jiraIssueKey}`}</p>
        <div className="section-header">
          <h2 id="issue-page-heading" ref={headingRef} tabIndex={-1}>{item.title}</h2>
          <div className="actions">
            {!editing && (
              <button type="button" className="button-primary" ref={focusTarget('edit-issue')} onClick={() => {
                setAnnouncement('')
                setEditing(true)
              }}>
                Edit issue
              </button>
            )}
            <button type="button" aria-label={`Export ${item.title} as PDF`} onClick={() => void handleExport()}>Export</button>
          </div>
        </div>
        <div className="issue-page-status">
          <label htmlFor="issue-page-status">Status</label>
          <select id="issue-page-status" disabled={editing} value={item.status} onChange={(event) => {
            const status = event.target.value as Status
            dispatch({ type: 'workItem/updated', workItem: moveWorkItem(item, status, currentTimestamp()) })
            setAnnouncement(`Moved to ${statusLabel(status, project.customStatuses)}.`)
          }}>
            {projectStatuses(project.customStatuses).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
      </header>
      <p role="status" className={announcement ? 'announcement' : 'visually-hidden'}>{announcement}</p>
      {actionError && <p role="alert" className="field-error">{actionError}</p>}
      <div className="issue-page-layout">
        <div className="issue-page-content">
          {editing ? (
            <WorkItemForm
              key={item.id}
              title="Edit issue"
              submitLabel="Save changes"
              assignees={assignees}
              initial={toWorkItemInput(item)}
              onSubmit={(input) => {
                dispatch({ type: 'workItem/updated', workItem: updateWorkItem(item, input, currentTimestamp()) })
                setAnnouncement('Changes saved.')
                finishEdit()
              }}
              onCancel={finishEdit}
            />
          ) : (
            <>
              <h3>Description</h3>
              <p className="item-description">{item.description || 'No description yet.'}</p>
              <h3>Acceptance criteria</h3>
              {item.acceptanceCriteria.length ? (
                <ul className="item-criteria">
                  {item.acceptanceCriteria.map((criterion, index) => <li key={index}>{criterion}</li>)}
                </ul>
              ) : <p>No acceptance criteria yet.</p>}
              {!!item.jiraComments?.length && (
                <>
                  <h3>Jira comments</h3>
                  <ul className="issue-page-comments">
                    {item.jiraComments.map((comment, index) => <li key={index} className="item-description">{comment}</li>)}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
        <aside className="issue-page-details" aria-label="Issue details">
          <dl>
            <dt>Type</dt><dd>{TYPE_LABELS[item.type]}</dd>
            <dt>Priority</dt><dd>{PRIORITY_LABELS[item.priority]}</dd>
            <dt>SprintLab assignee</dt><dd>{assignee?.name ?? (item.assigneeId ? 'Unknown assignee' : 'Unassigned')}</dd>
            {item.jiraAssignee !== undefined && <><dt>Jira assignee</dt><dd>{item.jiraAssignee ?? 'Unassigned'}</dd></>}
          </dl>
          <div className="field">
            <label htmlFor="issue-page-sprint">Sprint</label>
            <select id="issue-page-sprint" disabled={editing} value={item.sprintId ?? ''} onChange={(event) => changeSprint(item, event.target.value)}>
              <option value="">No sprint</option>
              {sprint?.state === 'completed' && <option value={sprint.id} disabled>{sprint.name} (Completed)</option>}
              {assignableSprints(sprints, project.id).map((candidate) => (
                <option key={candidate.id} value={candidate.id}>{candidate.name} ({SPRINT_STATE_LABELS[candidate.state]})</option>
              ))}
            </select>
          </div>
          {!!item.jiraFields?.length && (
            <details className="issue-page-jira-fields">
              <summary>Jira fields</summary>
              <dl>
                {item.jiraFields.map(({ name, value }, index) => (
                  <div key={index}>
                    <dt>{name || 'Unnamed column'}</dt>
                    <dd className="item-description">{value || '—'}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </aside>
      </div>
    </section>
  )
}
