import { useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router'
import type { Assignee, CustomStatus, Sprint, Status, WorkItem } from '../../domain/types'
import { SPRINT_STATE_LABELS } from '../../domain/sprint'
import { PRIORITY_LABELS, projectStatuses, TYPE_LABELS } from '../../domain/workItem'

interface BoardProps {
  items: WorkItem[]
  customStatuses?: CustomStatus[]
  assignees: Assignee[]
  /** All of the project's sprints; completed ones only appear on items already in them. */
  sprints: Sprint[]
  /** Planned and active sprints that items can be moved into. */
  assignable: Sprint[]
  /** Id of an item whose status control should take focus after it renders in its new column. */
  pendingFocus: RefObject<string | null>
  issueHref?: (item: WorkItem) => string
  canEdit: boolean
  issueEdit?: { itemId: string; content: ReactNode; onCancel: () => void }
  activeSprintView?: boolean
  moveFeedback?: { itemId: string; message: string }
  onMove: (item: WorkItem, status: Status) => void
  onAssign: (item: WorkItem, sprintId: string | null) => void
  onEdit: (item: WorkItem, fromPanel?: boolean) => void
  /** Downloads the item as a Markdown file. Read-only, so it stays available while a form is open. */
  onExport: (item: WorkItem) => void
  /** Lets the parent return focus to an item's Edit button after its form closes. */
  editButtonRef?: (itemId: string) => (el: HTMLButtonElement | null) => void
  panelEditButtonRef?: BoardProps['editButtonRef']
}

function criteriaLabel(count: number) {
  return count === 1 ? '1 acceptance criterion' : `${count} acceptance criteria`
}

function sprintOptionLabel(sprint: Sprint) {
  return `${sprint.name} (${SPRINT_STATE_LABELS[sprint.state]})`
}

export function Board({
  items,
  customStatuses,
  assignees,
  sprints,
  assignable,
  pendingFocus,
  issueHref,
  canEdit,
  issueEdit,
  activeSprintView = false,
  moveFeedback,
  onMove,
  onAssign,
  onEdit,
  onExport,
  editButtonRef,
  panelEditButtonRef,
}: BoardProps) {
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null)
  const focusIssueHeading = useRef<string | null>(null)
  const focusIssueStatus = useRef<string | null>(null)
  const columns = projectStatuses(customStatuses)
  const orderedItems = activeSprintView
    ? columns.flatMap(({ id: status }) => items.filter((item) => item.status === status))
    : []
  const openItemId = issueEdit?.itemId ?? selectedItemId
  const selectedIndex = orderedItems.findIndex((item) => item.id === openItemId)

  function openIssue(itemId: string) {
    focusIssueHeading.current = itemId
    setSelectedItemId(itemId)
  }

  function closeIssue(itemId: string) {
    setSelectedItemId(null)
    document.getElementById(`issue-trigger-${itemId}`)?.focus()
  }

  const assigneeNames = new Map(assignees.map((person) => [person.id, person.name]))
  return (
    <>
    <nav aria-label="Board columns" className="board-jump-links" data-active-sprint={activeSprintView} hidden={items.length === 0}>
      {columns.map(({ id: status, name }) => (
        <a key={status} data-empty={items.every((item) => item.status !== status)} href={`#column-${status}`}>
          {name} <span>({items.filter((item) => item.status === status).length})</span>
        </a>
      ))}
    </nav>
    <div className="board" data-custom-statuses={Boolean(customStatuses?.length)} data-has-items={items.length > 0}>
      {columns.map(({ id: status, name, category }) => {
        const columnItems = items.filter((item) => item.status === status)
        const headingId = `column-${status}`
        return (
          <section key={status} className={`board-column${columnItems.length === 0 ? ' board-column-empty' : ''}`} data-status={status} data-category={category} aria-labelledby={headingId}>
            <h3 id={headingId}>
              <span className="column-label"><span className="status-dot" aria-hidden="true" />{name}</span>{' '}<span className="column-count">({columnItems.length})</span>
            </h3>
            {columnItems.length === 0 ? (
              <p className="empty-state">No items</p>
            ) : (
              <ul className="card-list">
                {columnItems.map((item) => {
                  const selectId = `status-${item.id}`
                  const sprintSelectId = `sprint-${item.id}`
                  const current = sprints.find((s) => s.id === item.sprintId)
                  const showCurrentCompleted = current?.state === 'completed'
                  const detailsId = `item-details-${item.id}`
                  const expanded = item.id === openItemId
                  const edit = issueEdit?.itemId === item.id ? issueEdit : undefined
                  const assignment = (
                    <div className="card-assignment">
                      <label className="card-control-label" htmlFor={sprintSelectId}>
                        Sprint{' '}<span className="visually-hidden">for {item.title}</span>
                      </label>
                      <select
                        id={sprintSelectId}
                        value={item.sprintId ?? ''}
                        onChange={(e) => {
                          setSelectedItemId(null)
                          onAssign(item, e.target.value || null)
                        }}
                      >
                        <option value="">No sprint</option>
                        {showCurrentCompleted && current && (
                          <option value={current.id} disabled>
                            {sprintOptionLabel(current)}
                          </option>
                        )}
                        {assignable.map((s) => (
                          <option key={s.id} value={s.id}>
                            {sprintOptionLabel(s)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )
                  const criteria = item.acceptanceCriteria.length > 0 ? (
                    <ul className="item-criteria">
                      {item.acceptanceCriteria.map((criterion, index) => <li key={index}>{criterion}</li>)}
                    </ul>
                  ) : <p className="field-hint">No acceptance criteria yet.</p>
                  const itemDetails = (
                    <>
                      {!activeSprintView && assignment}
                      {item.description && (
                        <>
                          {activeSprintView && <h5>Description</h5>}
                          <p className="item-description">{item.description}</p>
                        </>
                      )}
                      <h5>Acceptance criteria</h5>
                      {criteria}
                      {item.jiraComments && item.jiraComments.length > 0 && (
                        <>
                          <h5>Jira comments</h5>
                          <ul className="item-criteria">
                            {item.jiraComments.map((comment, index) => <li key={index} className="item-description">{comment}</li>)}
                          </ul>
                        </>
                      )}
                      {activeSprintView && assignment}
                    </>
                  )
                  return (
                    <li key={item.id} className="card">
                      <h4>
                        {activeSprintView ? (
                          <button
                            type="button"
                            id={`issue-trigger-${item.id}`}
                            className="item-title-button"
                            aria-expanded={expanded}
                            aria-controls={detailsId}
                            disabled={!!issueEdit}
                            onClick={() => expanded ? closeIssue(item.id) : openIssue(item.id)}
                          >
                            <span>{item.title}</span>
                          </button>
                        ) : item.title}
                      </h4>
                      <div className="card-topline">
                        <span className={`badge badge-${item.type}`}>{TYPE_LABELS[item.type]}</span>
                        <span className={`priority priority-${item.priority}`}>{PRIORITY_LABELS[item.priority]} priority</span>
                      </div>
                      {item.acceptanceCriteria.length > 0 && (
                        <p className="item-meta">{criteriaLabel(item.acceptanceCriteria.length)}</p>
                      )}
                      {item.jiraIssueKey && <p className="item-meta">Jira issue: {item.jiraIssueKey}</p>}
                      {item.assigneeId && <p className="item-meta">SprintLab assignee: {assigneeNames.get(item.assigneeId) ?? 'Unknown assignee'}</p>}
                      {item.jiraAssignee !== undefined && <p className="item-meta">Jira assignee: {item.jiraAssignee ?? 'Unassigned'}</p>}
                      {!activeSprintView && <p className="card-sprint">{current ? `Sprint: ${current.name}` : 'No sprint assigned'}</p>}
                      <div className="card-actions">
                        {!expanded && moveFeedback?.itemId === item.id && <p className="move-feedback">{moveFeedback.message}</p>}
                        <label className="visually-hidden" htmlFor={selectId}>Status of {item.title}</label>
                        <select
                          id={selectId}
                          disabled={!!issueEdit}
                          value={item.status}
                          onChange={(e) => onMove(item, e.target.value as Status)}
                          ref={(el) => {
                            if (el && pendingFocus.current === item.id && focusIssueStatus.current !== item.id) {
                              if (activeSprintView) {
                                el.focus({ preventScroll: true })
                                el.parentElement?.scrollIntoView?.({ block: 'nearest' })
                              } else {
                                el.focus()
                              }
                              pendingFocus.current = null
                            }
                          }}
                        >
                          {columns.map(({ id: s, name }) => (
                            <option key={s} value={s}>
                              {name}
                            </option>
                          ))}
                        </select>
                        {canEdit && (
                          <button
                            type="button"
                            ref={editButtonRef?.(item.id)}
                            disabled={!!issueEdit}
                            aria-label={`Edit ${item.title}`}
                            onClick={() => {
                              if (activeSprintView) setSelectedItemId(null)
                              onEdit(item)
                            }}
                          >
                            Edit
                          </button>
                        )}
                        {issueHref && (
                          <Link className="issue-page-link" to={issueHref(item)} aria-label={`View issue ${item.title}`}>
                            View issue
                          </Link>
                        )}
                        <button type="button" aria-label={`Export ${item.title} as PDF`} onClick={() => onExport(item)}>
                          Export
                        </button>
                      </div>
                      {activeSprintView ? (
                        <aside
                          id={detailsId}
                          className="item-details item-reading issue-inspector"
                          aria-labelledby={edit ? undefined : `issue-heading-${item.id}`}
                          aria-label={edit ? `Edit ${item.title}` : undefined}
                          hidden={!expanded}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape' && !e.defaultPrevented) {
                              e.stopPropagation()
                              if (edit) edit.onCancel()
                              else closeIssue(item.id)
                            }
                          }}
                        >
                          {edit ? edit.content : expanded && (
                            <>
                              <div className="issue-inspector-header">
                                <div className="issue-inspector-nav">
                                  <button
                                    type="button"
                                    disabled={selectedIndex <= 0}
                                    onClick={() => openIssue(orderedItems[selectedIndex - 1].id)}
                                  >
                                    Previous
                                  </button>
                                  <button
                                    type="button"
                                    disabled={selectedIndex >= orderedItems.length - 1}
                                    onClick={() => openIssue(orderedItems[selectedIndex + 1].id)}
                                  >
                                    Next
                                  </button>
                                  <button type="button" onClick={() => closeIssue(item.id)}>Close</button>
                                  {issueHref && <Link className="issue-page-link" to={issueHref(item)}>Full issue page</Link>}
                                </div>
                                {item.jiraIssueKey && <p className="item-meta">{item.jiraIssueKey}</p>}
                                <p
                                  className="issue-inspector-title"
                                  id={`issue-heading-${item.id}`}
                                  tabIndex={-1}
                                  ref={(element) => {
                                    if (element && focusIssueHeading.current === item.id) {
                                      element.focus()
                                      focusIssueHeading.current = null
                                    }
                                  }}
                                >
                                  {item.title}
                                </p>
                                <div className="issue-inspector-status">
                                  <label htmlFor={`issue-status-${item.id}`}>Issue status</label>
                                  <select
                                    id={`issue-status-${item.id}`}
                                    value={item.status}
                                    onChange={(e) => {
                                      focusIssueStatus.current = item.id
                                      onMove(item, e.target.value as Status)
                                    }}
                                    ref={(element) => {
                                      if (element && focusIssueStatus.current === item.id && pendingFocus.current === item.id) {
                                        element.focus()
                                        focusIssueStatus.current = null
                                        pendingFocus.current = null
                                      }
                                    }}
                                  >
                                    {columns.map(({ id: status, name }) => (
                                      <option key={status} value={status}>{name}</option>
                                    ))}
                                  </select>
                                  {canEdit && (
                                    <button type="button" ref={panelEditButtonRef?.(item.id)} onClick={() => onEdit(item, true)}>
                                      Edit issue
                                    </button>
                                  )}
                                </div>
                                {moveFeedback?.itemId === item.id && <p className="move-feedback">{moveFeedback.message}</p>}
                              </div>
                            </>
                          )}
                          {!edit && itemDetails}
                        </aside>
                      ) : (
                        <details className="item-details">
                          <summary>Details and sprint</summary>
                          {itemDetails}
                        </details>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )
      })}
    </div>
    </>
  )
}
