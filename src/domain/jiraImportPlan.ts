import type { JiraField, Sprint, Status, WorkItem } from './types'
import type { JiraIssue } from './jiraCsv'

export function mergeJiraFields(previous: JiraField[], incoming: JiraField[]): JiraField[] {
  const columnKey = (name: string) => name.trim().toLowerCase()
  // Replace all occurrences of a column supplied by the latest import.
  const incomingNames = new Set(incoming.map(({ name }) => columnKey(name)))
  return [...incoming, ...previous.filter(({ name }) => !incomingNames.has(columnKey(name)))]
}

export function planJiraImport(issues: JiraIssue[], workItems: WorkItem[], projectId: string, sprints: Sprint[]) {
  const completedSprintIds = new Set(
    sprints.filter((sprint) => sprint.projectId === projectId && sprint.state === 'completed').map((sprint) => sprint.id),
  )
  const matches = new Map<string, WorkItem[]>()
  for (const item of workItems) {
    if (item.projectId !== projectId) continue
    // Earlier imports stored the Jira key on the first line of the description.
    const legacyKey = /^Jira issue (\S+)(?:\n\n|$)/.exec(item.description)?.[1]
    const key = (item.jiraIssueKey ?? legacyKey)?.trim().toUpperCase()
    if (!key) continue
    const existing = matches.get(key)
    if (existing) existing.push(item)
    else matches.set(key, [item])
  }

  const added: JiraIssue[] = []
  const updated: { issue: JiraIssue; item: WorkItem; status: Status }[] = []
  const ambiguousKeys: string[] = []
  for (const issue of issues) {
    const existing = matches.get(issue.key)
    if (!existing) added.push(issue)
    else if (existing.length === 1) {
      const [item] = existing
      const completed = item.sprintId !== null && completedSprintIds.has(item.sprintId)
      updated.push({ issue, item, status: completed ? item.status : issue.status ?? item.status })
    } else ambiguousKeys.push(issue.key)
  }
  return { added, updated, ambiguousKeys }
}
