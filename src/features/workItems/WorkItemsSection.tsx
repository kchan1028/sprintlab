import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  assignWorkItem,
  assignableSprints,
  filterToParam,
  matchesFilter,
  parseSprintFilter,
  type SprintFilter,
} from '../../domain/planning'
import { SPRINT_STATE_LABELS, sortSprints } from '../../domain/sprint'
import { storyAssigneeName, storyDocument, storyExportFilename } from '../../domain/storyExport'
import type { Project, Status, WorkItem } from '../../domain/types'
import {
  createWorkItem,
  isDone,
  statusLabel,
  moveWorkItem,
  toWorkItemInput,
  updateWorkItem,
  type WorkItemInput,
} from '../../domain/workItem'
import { downloadBlob } from '../../lib/download'
import { storyPdfBlob, unprintableCharacters } from '../../lib/storyPdf'
import { useFocusReturn } from '../../lib/useFocusReturn'
import { useAppData } from '../../state/useAppData'
import { Board } from './Board'
import { WorkItemForm } from './WorkItemForm'

type Editing = { mode: 'none' } | { mode: 'create' } | { mode: 'edit'; itemId: string; fromPanel?: boolean }

function now() {
  return new Date().toISOString()
}

export function WorkItemsSection({ project }: { project: Project }) {
  const { data, dispatch } = useAppData()
  const assignees = data.assignees ?? []
  const [editing, setEditing] = useState<Editing>({ mode: 'none' })
  const [assignError, setAssignError] = useState<string | null>(null)
  const [exportStatus, setExportStatus] = useState('')
  const [exportError, setExportError] = useState<string | null>(null)
  const [moveFeedback, setMoveFeedback] = useState<{ itemId: string; title: string; message: string } | null>(null)
  const pendingFocus = useRef<string | null>(null)
  const filterRef = useRef<HTMLSelectElement>(null)
  /** One export at a time, so every downloaded PDF reports its own result and warnings. */
  const exporting = useRef(false)
  const [searchParams, setSearchParams] = useSearchParams()
  const { returnTo, focusTarget } = useFocusReturn()

  /** Closes the form and sends focus back to the button that opened it. */
  const close = () => {
    returnTo(editing.mode === 'edit' ? `${editing.fromPanel ? 'panel-edit' : 'edit'}-${editing.itemId}` : 'new')
    setEditing({ mode: 'none' })
  }

  const items = data.workItems.filter((w) => w.projectId === project.id)
  const sprints = sortSprints(data.sprints.filter((s) => s.projectId === project.id))
  const assignable = assignableSprints(sprints, project.id)
  const active = sprints.find((sprint) => sprint.state === 'active')
  const requestedFilter = searchParams.get('sprint')
  const filter = requestedFilter === null && active
    ? { kind: 'sprint' as const, sprintId: active.id }
    : parseSprintFilter(requestedFilter, sprints)
  const activeSprintView = filter.kind === 'sprint' && filter.sprintId === active?.id
  const visibleItems = items.filter((w) => matchesFilter(w, filter))

  function setFilter(next: SprintFilter) {
    setMoveFeedback(null)
    const value = filterToParam(next)
    setSearchParams(
      (current) => {
        // Copy rather than mutate the router's current params.
        const next = new URLSearchParams(current)
        next.set('sprint', value)
        return next
      },
      { replace: true },
    )
  }

  function handleFilterChange(value: string) {
    setFilter(value === 'all' ? { kind: 'all' } : value === 'none' ? { kind: 'none' } : { kind: 'sprint', sprintId: value })
  }
  const editingItem = editing.mode === 'edit' ? items.find((w) => w.id === editing.itemId) : undefined

  function handleCreate(input: WorkItemInput) {
    const workItem = createWorkItem(input, project.id, crypto.randomUUID(), now())
    dispatch({ type: 'workItem/created', workItem })
    // New work remains unassigned; reveal it when the current sprint filter would hide it.
    if (!matchesFilter(workItem, filter)) setFilter({ kind: 'none' })
    close()
  }

  function handleUpdate(item: WorkItem, input: WorkItemInput) {
    dispatch({ type: 'workItem/updated', workItem: updateWorkItem(item, input, now()) })
    close()
  }

  function handleMove(item: WorkItem, status: Status) {
    const moved = moveWorkItem(item, status, now())
    if (moved === item) return
    // The card remounts in its new column; return focus to its status control there.
    pendingFocus.current = item.id
    if (activeSprintView) {
      const done = isDone(status, project.customStatuses)
        ? visibleItems.filter((candidate) => candidate.id !== item.id && isDone(candidate.status, project.customStatuses)).length + 1
        : null
      const progress = done === null ? '' : ` ${done} of ${visibleItems.length} items done.`
      setMoveFeedback({ itemId: item.id, title: item.title, message: `Moved to ${statusLabel(status, project.customStatuses)}.${progress}` })
    }
    dispatch({ type: 'workItem/updated', workItem: moved })
  }

  async function handleExport(item: WorkItem) {
    const assigneeName = storyAssigneeName(item, assignees)
    const sprintName = sprints.find((s) => s.id === item.sprintId)?.name ?? null
    const story = storyDocument(item, { assigneeName, projectName: project.name, sprintName, customStatuses: project.customStatuses })
    const filename = storyExportFilename(item, assigneeName)
    if (exporting.current) return
    exporting.current = true
    setExportError(null)
    setExportStatus(`Preparing the PDF for “${item.title}”…`)
    let blob: Blob
    try {
      blob = await storyPdfBlob(story)
    } catch {
      setExportStatus('')
      setExportError(`Couldn’t create the PDF for “${item.title}”. Check your connection and try again.`)
      return
    } finally {
      exporting.current = false
    }
    downloadBlob(filename, blob)
    const missing = unprintableCharacters(story)
    setExportStatus(
      missing.length
        ? `Exported ${filename}. The PDF font can’t show ${missing.slice(0, 8).join(' ')}${missing.length > 8 ? ' and others' : ''}, so they appear blank.`
        : `Exported ${filename}.`,
    )
  }

  function handleAssign(item: WorkItem, sprintId: string | null) {
    const sprint = sprintId ? (sprints.find((s) => s.id === sprintId) ?? null) : null
    const result = assignWorkItem(item, sprint, now())
    if (!result.ok) {
      setAssignError(result.reason)
      return
    }
    setAssignError(null)
    if (result.item === item) return
    // If the item no longer matches the filter its card disappears; keep keyboard focus nearby.
    if (!matchesFilter(result.item, filter)) filterRef.current?.focus()
    dispatch({ type: 'workItem/updated', workItem: result.item })
  }

  const filterValue = filter.kind === 'sprint' ? filter.sprintId : filter.kind

  const editInPanel = activeSprintView && visibleItems.some((item) => item.id === editingItem?.id)
  const editForm = editingItem && (
    <WorkItemForm
      key={editingItem.id}
      title={`Edit ${editingItem.title}`}
      submitLabel="Save changes"
      assignees={assignees}
      initial={toWorkItemInput(editingItem)}
      onSubmit={(input) => handleUpdate(editingItem, input)}
      onCancel={close}
    />
  )

  return (
    <section aria-labelledby="board-heading" className="work-section">
      <div className="section-header">
        <h2 id="board-heading">Board</h2>
        {(editing.mode === 'none' || editInPanel) && (
          <button type="button" className="button-primary" ref={focusTarget('new')} disabled={editInPanel} onClick={() => setEditing({ mode: 'create' })}>
            New work item
          </button>
        )}
      </div>

      {editing.mode === 'create' && (
        <>
          <p className="field-hint">New items start in Backlog with no sprint assigned.</p>
          <WorkItemForm title="New work item" submitLabel="Create work item" assignees={assignees} onSubmit={handleCreate} onCancel={close} />
        </>
      )}
      {!editInPanel && editForm}

      {items.length === 0 && editing.mode === 'none' && (
        <p className="empty-state">No work items yet. New items start in Backlog.</p>
      )}

      <div className="board-toolbar">
        <label htmlFor="sprint-filter">Show</label>
        <select id="sprint-filter" disabled={editInPanel} aria-describedby="sprint-filter-help" ref={filterRef} value={filterValue} onChange={(e) => handleFilterChange(e.target.value)}>
          <option value="all">All items</option>
          <option value="none">No sprint (product backlog)</option>
          {sprints.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({SPRINT_STATE_LABELS[s.state]})
            </option>
          ))}
        </select>
        {filter.kind !== 'all' && (
          <p className="filter-status" role="status">
            Showing {visibleItems.length} of {items.length} items.{' '}
            <button type="button" className="link-button" disabled={editInPanel} onClick={() => {
              filterRef.current?.focus()
              setFilter({ kind: 'all' })
            }}>
              Show all
            </button>
          </p>
        )}
        {active && !activeSprintView && (
          <button type="button" className="link-button" disabled={editInPanel} onClick={() => {
            filterRef.current?.focus()
            setFilter({ kind: 'sprint', sprintId: active.id })
          }}>
            Back to {active.name}
          </button>
        )}
      </div>
      <p aria-live="polite" aria-atomic="true" className="visually-hidden">
        {activeSprintView && moveFeedback ? `${moveFeedback.title}. ${moveFeedback.message}` : null}
      </p>
      <p id="sprint-filter-help" className="visually-hidden">
        Status tracks progress. Sprint groups planned work. No sprint means product backlog.
      </p>
      {exportStatus && (
        <p role="status" className="field-hint">
          {exportStatus}
        </p>
      )}
      {exportError && (
        <p role="alert" className="field-error">
          {exportError}
        </p>
      )}
      {assignError && (
        <p role="alert" className="field-error">
          {assignError}
        </p>
      )}

      <Board
        items={visibleItems}
        customStatuses={project.customStatuses}
        issueHref={(item) => {
          const params = searchParams.toString()
          return `/projects/${encodeURIComponent(project.id)}/issues/${encodeURIComponent(item.id)}${params ? `?${params}` : ''}`
        }}
        activeSprintView={activeSprintView}
        moveFeedback={activeSprintView ? moveFeedback ?? undefined : undefined}
        assignees={assignees}
        sprints={sprints}
        assignable={assignable}
        pendingFocus={pendingFocus}
        issueEdit={editInPanel && editingItem ? { itemId: editingItem.id, content: editForm, onCancel: close } : undefined}
        canEdit={editing.mode === 'none' || editInPanel}
        onMove={handleMove}
        onAssign={handleAssign}
        onExport={handleExport}
        editButtonRef={(id) => focusTarget(`edit-${id}`)}
        panelEditButtonRef={(id) => focusTarget(`panel-edit-${id}`)}
        onEdit={(item, fromPanel) => setEditing({ mode: 'edit', itemId: item.id, fromPanel })}
      />
    </section>
  )
}
