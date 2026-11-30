import { Link } from 'react-router'
import type { RefObject } from 'react'
import type { Assignee, CustomStatus, Sprint, Status, WorkItem } from '../../domain/types'
import { PRIORITY_LABELS, projectStatuses, TYPE_LABELS } from '../../domain/workItem'

interface BoardProps {
  items: WorkItem[]
  customStatuses?: CustomStatus[]
  assignees: Assignee[]
  /** All of the project's sprints; completed ones only appear on items already in them. */
  sprints: Sprint[]
  /** Id of an item whose status control should take focus after it renders in its new column. */
  pendingFocus: RefObject<string | null>
  issueHref: (item: WorkItem) => string
  activeSprintView?: boolean
  moveFeedback?: { itemId: string; message: string }
  onMove: (item: WorkItem, status: Status) => void
}

function criteriaLabel(count: number) {
  return count === 1 ? '1 acceptance criterion' : `${count} acceptance criteria`
}

export function Board({
  items,
  customStatuses,
  assignees,
  sprints,
  pendingFocus,
  issueHref,
  activeSprintView = false,
  moveFeedback,
  onMove,
}: BoardProps) {
  const columns = projectStatuses(customStatuses)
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
                  const current = sprints.find((s) => s.id === item.sprintId)
                  return (
                    <li key={item.id} className="card">
                      <h4><Link className="card-link" to={issueHref(item)}>{item.title}</Link></h4>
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
                          {columns.map(({ id: s, name }) => (
                            <option key={s} value={s}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </div>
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
