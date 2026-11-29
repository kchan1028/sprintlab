import { useState, type RefObject } from 'react'
import type { Assignee, Sprint, Status, WorkItem } from '../../domain/types'
import { SPRINT_STATE_LABELS } from '../../domain/sprint'
import { PRIORITY_LABELS, STATUSES, STATUS_LABELS, TYPE_LABELS } from '../../domain/workItem'

interface BoardProps {
  items: WorkItem[]
  assignees: Assignee[]
  /** All of the project's sprints; completed ones only appear on items already in them. */
  sprints: Sprint[]
  /** Planned and active sprints that items can be moved into. */
  assignable: Sprint[]
  /** Id of an item whose status control should take focus after it renders in its new column. */
  pendingFocus: RefObject<string | null>
  canEdit: boolean
  activeSprintView?: boolean
  moveFeedback?: { itemId: string; message: string }
  onMove: (item: WorkItem, status: Status) => void
  onAssign: (item: WorkItem, sprintId: string | null) => void
  onEdit: (item: WorkItem) => void
  /** Downloads the item as a Markdown file. Read-only, so it stays available while a form is open. */
  onExport: (item: WorkItem) => void
  /** Lets the parent return focus to an item's Edit button after its form closes. */
  editButtonRef?: (itemId: string) => (el: HTMLButtonElement | null) => void
}

function criteriaLabel(count: number) {
  return count === 1 ? '1 acceptance criterion' : `${count} acceptance criteria`
}

function sprintOptionLabel(sprint: Sprint) {
  return `${sprint.name} (${SPRINT_STATE_LABELS[sprint.state]})`
}

export function Board({
  items,
  assignees,
  sprints,
  assignable,
  pendingFocus,
  canEdit,
  activeSprintView = false,
  moveFeedback,
  onMove,
  onAssign,
  onEdit,
  onExport,
  editButtonRef,
}: BoardProps) {
  const [expandedItems, setExpandedItems] = useState<Set<string>>(() => new Set())

  function toggleItem(itemId: string) {
    setExpandedItems((previous) => {
      const next = new Set(previous)
      if (next.has(itemId)) next.delete(itemId)
      else next.add(itemId)
      return next
    })
  }

  const assigneeNames = new Map(assignees.map((person) => [person.id, person.name]))
  return (
    <>
    <nav aria-label="Board columns" className="board-jump-links" data-active-sprint={activeSprintView} hidden={items.length === 0}>
      {STATUSES.map((status) => (
        <a key={status} data-empty={items.every((item) => item.status !== status)} href={`#column-${status}`}>
          {STATUS_LABELS[status]} <span>({items.filter((item) => item.status === status).length})</span>
        </a>
      ))}
    </nav>
    <div className="board" data-has-items={items.length > 0}>
      {STATUSES.map((status) => {
        const columnItems = items.filter((item) => item.status === status)
        const headingId = `column-${status}`
        return (
          <section key={status} className={`board-column${columnItems.length === 0 ? ' board-column-empty' : ''}`} data-status={status} aria-labelledby={headingId}>
            <h3 id={headingId}>
              <span className="column-label"><span className="status-dot" aria-hidden="true" />{STATUS_LABELS[status]}</span>{' '}<span className="column-count">({columnItems.length})</span>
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
                  const expanded = expandedItems.has(item.id)
                  const assignment = (
                    <div className="card-assignment">
                      <label className="card-control-label" htmlFor={sprintSelectId}>
                        Sprint{' '}<span className="visually-hidden">for {item.title}</span>
                      </label>
                      <select
                        id={sprintSelectId}
                        value={item.sprintId ?? ''}
                        onChange={(e) => onAssign(item, e.target.value || null)}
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
                      {activeSprintView && <><h5>Acceptance criteria</h5>{criteria}</>}
                      {item.jiraComments && item.jiraComments.length > 0 && (
                        <>
                          <h5>Jira comments</h5>
                          <ul className="item-criteria">
                            {item.jiraComments.map((comment, index) => <li key={index} className="item-description">{comment}</li>)}
                          </ul>
                        </>
                      )}
                      {activeSprintView ? assignment : criteria}
                      <button type="button" className="item-export" onClick={() => onExport(item)}>
                        Export as Markdown{' '}<span className="visually-hidden">for {item.title}</span>
                      </button>
                    </>
                  )
                  return (
                    <li key={item.id} className="card">
                      <h4>
                        {activeSprintView ? (
                          <button
                            type="button"
                            className="item-title-button"
                            aria-expanded={expanded}
                            aria-controls={detailsId}
                            onClick={() => toggleItem(item.id)}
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
                        {moveFeedback?.itemId === item.id && <p className="move-feedback">{moveFeedback.message}</p>}
                        <label className="visually-hidden" htmlFor={selectId}>Status of {item.title}</label>
                        <select
                          id={selectId}
                          value={item.status}
                          onChange={(e) => onMove(item, e.target.value as Status)}
                          ref={(el) => {
                            if (el && pendingFocus.current === item.id) {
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
                          {STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {STATUS_LABELS[s]}
                            </option>
                          ))}
                        </select>
                        {canEdit && (
                          <button
                            type="button"
                            ref={editButtonRef?.(item.id)}
                            aria-label={`Edit ${item.title}`}
                            onClick={() => onEdit(item)}
                          >
                            Edit
                          </button>
                        )}
                      </div>
                      {activeSprintView ? (
                        <div id={detailsId} className="item-details item-reading" hidden={!expanded}>
                          {itemDetails}
                        </div>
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
