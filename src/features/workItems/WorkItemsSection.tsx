import { useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  filterToParam,
  matchesAssignee,
  matchesFilter,
  parseAssigneeFilter,
  parseSprintFilter,
  type AssigneeFilter,
  type SprintFilter,
} from '../../domain/planning'
import { SPRINT_STATE_LABELS, sortSprints } from '../../domain/sprint'
import type { Project, WorkItem } from '../../domain/types'
import {
  createWorkItem,
  type WorkItemInput,
} from '../../domain/workItem'
import { useFocusReturn } from '../../lib/useFocusReturn'
import { useAppData } from '../../state/useAppData'
import { Board } from './Board'
import { WorkItemForm } from './WorkItemForm'
import { WorkItemList } from './WorkItemList'

function now() {
  return new Date().toISOString()
}

export function WorkItemsSection({ project }: { project: Project }) {
  const { data, dispatch } = useAppData()
  const assignees = data.assignees ?? []
  const [creating, setCreating] = useState(false)
  const filterRef = useRef<HTMLSelectElement>(null)
  const assigneeRef = useRef<HTMLSelectElement>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const { returnTo, focusTarget } = useFocusReturn()

  /** Closes the form and sends focus back to the button that opened it. */
  const close = () => {
    returnTo('new')
    setCreating(false)
  }

  const items = data.workItems.filter((w) => w.projectId === project.id)
  const sprints = sortSprints(data.sprints.filter((s) => s.projectId === project.id))
  const active = sprints.find((sprint) => sprint.state === 'active')
  const listView = searchParams.get('view') === 'list'
  const requestedFilter = searchParams.get('sprint')
  const filter = requestedFilter === null && active
    ? { kind: 'sprint' as const, sprintId: active.id }
    : parseSprintFilter(requestedFilter, sprints)
  const assigneeFilter = parseAssigneeFilter(searchParams.get('assignee'), assignees)
  const activeSprintView = filter.kind === 'sprint' && filter.sprintId === active?.id
  const visibleItems = items.filter((w) => matchesFilter(w, filter) && matchesAssignee(w, assigneeFilter))
  const sprintFiltered = filter.kind !== 'all'
  const assigneeFiltered = assigneeFilter.kind !== 'all'

  function writeParams(change: (params: URLSearchParams) => void) {
    setSearchParams((current) => {
      // Copy rather than mutate the router's current params.
      const next = new URLSearchParams(current)
      change(next)
      return next
    }, { replace: true })
  }

  function setSprintParam(params: URLSearchParams, next: SprintFilter) {
    params.set('sprint', filterToParam(next))
  }

  function setAssigneeParam(params: URLSearchParams, next: AssigneeFilter) {
    if (next.kind === 'all') params.delete('assignee')
    else params.set('assignee', next.kind === 'none' ? 'none' : next.assigneeId)
  }

  function setFilter(next: SprintFilter) {
    writeParams((params) => setSprintParam(params, next))
  }

  function setView(view: 'board' | 'list') {
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (view === 'list') next.set('view', view)
      else next.delete('view')
      return next
    }, { replace: true })
  }

  function issueHref(item: WorkItem) {
    const params = searchParams.toString()
    return `/projects/${encodeURIComponent(project.id)}/issues/${encodeURIComponent(item.id)}${params ? `?${params}` : ''}`
  }

  function handleFilterChange(value: string) {
    setFilter(value === 'all' ? { kind: 'all' } : value === 'none' ? { kind: 'none' } : { kind: 'sprint', sprintId: value })
  }

  function handleCreate(input: WorkItemInput) {
    const workItem = createWorkItem(input, project.id, crypto.randomUUID(), now())
    dispatch({ type: 'workItem/created', workItem })
    // New work starts with no sprint. Reveal it when either filter would hide it.
    const hideSprint = !matchesFilter(workItem, filter)
    const hideAssignee = !matchesAssignee(workItem, assigneeFilter)
    if (hideSprint || hideAssignee) {
      writeParams((params) => {
        if (hideSprint) setSprintParam(params, { kind: 'none' })
        if (hideAssignee) setAssigneeParam(params, { kind: 'all' })
      })
    }
    close()
  }

  const filterValue = filter.kind === 'sprint' ? filter.sprintId : filter.kind
  const assigneeValue = assigneeFilter.kind === 'assignee' ? assigneeFilter.assigneeId : assigneeFilter.kind

  return (
    <section aria-labelledby="board-heading" className="work-section">
      <div className="section-header">
        <h2 id="board-heading">Board</h2>
        {!creating && (
          <button type="button" className="button-primary" ref={focusTarget('new')} onClick={() => setCreating(true)}>
            New work item
          </button>
        )}
      </div>

      {creating && (
        <>
          <p className="field-hint">New items start in Backlog with no sprint assigned.</p>
          <WorkItemForm title="New work item" submitLabel="Create work item" assignees={assignees} onSubmit={handleCreate} onCancel={close} />
        </>
      )}

      {items.length === 0 && !creating && (
        <p className="empty-state">No work items yet. New items start in Backlog.</p>
      )}

      <div className="board-toolbar">
        <div className="work-view-controls" role="group" aria-label="Work item view">
          <button type="button" aria-pressed={!listView} onClick={() => setView('board')}>Board</button>
          <button type="button" aria-pressed={listView} onClick={() => setView('list')}>List</button>
        </div>
        <label htmlFor="sprint-filter">Show</label>
        <select id="sprint-filter" aria-describedby="sprint-filter-help" ref={filterRef} value={filterValue} onChange={(e) => handleFilterChange(e.target.value)}>
          <option value="all">All items</option>
          <option value="none">No sprint (product backlog)</option>
          {sprints.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({SPRINT_STATE_LABELS[s.state]})
            </option>
          ))}
        </select>
        <label htmlFor="assignee-filter">SprintLab assignee</label>
        <select
          id="assignee-filter"
          ref={assigneeRef}
          value={assigneeValue}
          onChange={(event) => {
            const value = event.target.value
            writeParams((params) => setAssigneeParam(params, value === 'all'
              ? { kind: 'all' }
              : value === 'none'
                ? { kind: 'none' }
                : { kind: 'assignee', assigneeId: value }))
          }}
        >
          <option value="all">All assignees</option>
          <option value="none">No SprintLab assignee</option>
          {assignees.map((person) => (
            <option key={person.id} value={person.id}>{person.name}</option>
          ))}
        </select>
        {(sprintFiltered || assigneeFiltered) && (
          <p className="filter-status" role="status">
            Showing {visibleItems.length} of {items.length} items.{' '}
            <button type="button" className="link-button" onClick={() => {
              ;(sprintFiltered ? filterRef : assigneeRef).current?.focus()
              writeParams((params) => {
                setSprintParam(params, { kind: 'all' })
                setAssigneeParam(params, { kind: 'all' })
              })
            }}>
              Show all
            </button>
          </p>
        )}
        {active && !activeSprintView && (
          <button type="button" className="link-button" onClick={() => {
            filterRef.current?.focus()
            setFilter({ kind: 'sprint', sprintId: active.id })
          }}>
            Back to {active.name}
          </button>
        )}
      </div>
      <p id="sprint-filter-help" className="visually-hidden">
        Status tracks progress. Sprint groups planned work. No sprint means product backlog.
      </p>
      {listView ? (
        visibleItems.length > 0 ? (
          <WorkItemList items={visibleItems} customStatuses={project.customStatuses} sprints={sprints} assignees={assignees} issueHref={issueHref} />
        ) : items.length > 0 ? (
          <p className="empty-state">
            {sprintFiltered && assigneeFiltered
              ? 'No work items match these filters.'
              : assigneeFiltered
                ? 'No work items match this assignee filter.'
                : 'No work items match this sprint filter.'}
          </p>
        ) : null
      ) : (
        <Board
          key={project.id}
          items={visibleItems}
          customStatuses={project.customStatuses}
          statusOrder={project.boardStatusOrder}
          onStatusOrderChange={(boardStatusOrder) => {
            dispatch({ type: 'project/updated', project: { ...project, boardStatusOrder, updatedAt: now() } })
          }}
          issueHref={issueHref}
          activeSprintView={activeSprintView}
          assignees={assignees}
          sprints={sprints}
        />
      )}
    </section>
  )
}
