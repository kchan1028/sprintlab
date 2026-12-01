import { Link } from 'react-router'
import type { Assignee, CustomStatus, Sprint, WorkItem } from '../../domain/types'
import { PRIORITY_LABELS, statusLabel, TYPE_LABELS } from '../../domain/workItem'

interface WorkItemListProps {
  items: WorkItem[]
  customStatuses?: CustomStatus[]
  sprints: Sprint[]
  assignees: Assignee[]
  issueHref: (item: WorkItem) => string
}

export function WorkItemList({ items, customStatuses, sprints, assignees, issueHref }: WorkItemListProps) {
  const sprintNames = new Map(sprints.map(({ id, name }) => [id, name]))
  const assigneeNames = new Map(assignees.map((person) => [person.id, person.name]))

  return (
    <ul className="work-item-list" role="list" aria-label="Work items">
      {items.map((item) => {
        const jiraStatus = item.jiraFields?.find(({ name }) => name.trim().toLowerCase() === 'status')?.value.trim()
        const sprint = item.sprintId ? sprintNames.get(item.sprintId) : undefined
        return (
          <li key={item.id}>
            <div className="work-item-list-title">
              {item.jiraIssueKey && <span className="item-meta">{item.jiraIssueKey}</span>}
              <Link to={issueHref(item)}>{item.title}</Link>
            </div>
            <div className="work-item-list-details">
              <span className="item-meta">{jiraStatus ? `Jira status: ${jiraStatus}` : `Status: ${statusLabel(item.status, customStatuses)}`}</span>
              <span className={`badge badge-${item.type}`}>{TYPE_LABELS[item.type]}</span>
              <span className={`priority priority-${item.priority}`}>{PRIORITY_LABELS[item.priority]} priority</span>
              <span className="item-meta">{sprint ? `Sprint: ${sprint}` : 'No sprint assigned'}</span>
              {item.assigneeId && (
                <span className="item-meta">SprintLab assignee: {assigneeNames.get(item.assigneeId) ?? 'Unknown assignee'}</span>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
