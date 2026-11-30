import { useEffect, useRef, useState, type FocusEvent } from 'react'
import { Link } from 'react-router'
import type { Assignee, CustomStatus, Sprint, WorkItem } from '../../domain/types'
import { PRIORITY_LABELS, projectStatuses, TYPE_LABELS } from '../../domain/workItem'

interface BoardProps {
  items: WorkItem[]
  customStatuses?: CustomStatus[]
  assignees: Assignee[]
  /** All of the project's sprints; completed ones only appear on items already in them. */
  sprints: Sprint[]
  issueHref: (item: WorkItem) => string
  activeSprintView?: boolean
}

function criteriaLabel(count: number) {
  return count === 1 ? '1 acceptance criterion' : `${count} acceptance criteria`
}

function revealFocusedColumn(event: FocusEvent<HTMLElement>) {
  const column = event.target.closest('.board-column')
  if (!(column instanceof HTMLElement)) return
  const board = column.closest('.board')
  if (!(board instanceof HTMLElement)) return
  const boardRect = board.getBoundingClientRect()
  const columnRect = column.getBoundingClientRect()
  const leftOverflow = boardRect.left - columnRect.left
  const rightOverflow = columnRect.right - boardRect.right
  if (leftOverflow > 1) board.scrollLeft -= leftOverflow
  else if (rightOverflow > 1) board.scrollLeft += rightOverflow
}

export function Board({
  items,
  customStatuses,
  assignees,
  sprints,
  issueHref,
  activeSprintView = false,
}: BoardProps) {
  const columns = projectStatuses(customStatuses)
  const assigneeNames = new Map(assignees.map((person) => [person.id, person.name]))
  const boardRef = useRef<HTMLDivElement>(null)
  const [overflows, setOverflows] = useState(false)
  useEffect(() => {
    const board = boardRef.current
    if (!board) return
    const update = () => {
      const next = board.scrollWidth > board.clientWidth + 1
      setOverflows((current) => (current === next ? current : next))
    }
    update()
    if (typeof ResizeObserver !== 'function') return
    const observer = new ResizeObserver(update)
    observer.observe(board)
    return () => observer.disconnect()
  }, [items, customStatuses])
  return (
    <>
    <nav aria-label="Board columns" className="board-jump-links" data-active-sprint={activeSprintView} data-overflows={overflows} hidden={items.length === 0}>
      {columns.map(({ id: status, name }) => (
        <a key={status} data-empty={items.every((item) => item.status !== status)} href={`#column-${status}`}>
          {name} <span>({items.filter((item) => item.status === status).length})</span>
        </a>
      ))}
    </nav>
    <div
      ref={boardRef}
      className="board"
      data-custom-statuses={Boolean(customStatuses?.length)}
      data-has-items={items.length > 0}
      onFocus={revealFocusedColumn}
      tabIndex={overflows ? 0 : undefined}
      role={overflows ? 'region' : undefined}
      aria-label={overflows ? 'Board' : undefined}
    >
      {columns.map(({ id: status, name, category }) => {
        const columnItems = items.filter((item) => item.status === status)
        const headingId = `column-${status}`
        return (
          <section key={status} className={`board-column${columnItems.length === 0 ? ' board-column-empty' : ''}`} data-status={status} data-category={category} aria-labelledby={headingId}>
            <h3 id={headingId} tabIndex={-1}>
              <span className="column-label"><span className="status-dot" aria-hidden="true" />{name}</span>{' '}<span className="column-count">({columnItems.length})</span>
            </h3>
            {columnItems.length === 0 ? (
              <p className="empty-state">No items</p>
            ) : (
              <ul className="card-list">
                {columnItems.map((item) => {
                  const jiraStatus = item.jiraFields?.find((field) => field.name.trim().toLowerCase() === 'status')?.value.trim()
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
                      <p className="item-meta card-status">{jiraStatus ? `Jira status: ${jiraStatus}` : `Status: ${name}`}</p>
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
