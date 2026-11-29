import type { WorkItem } from '../../domain/types'
import type { JiraIssue } from './jiraCsv'

export function planJiraImport(issues: JiraIssue[], workItems: WorkItem[], projectId: string) {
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
  const updated: { issue: JiraIssue; item: WorkItem }[] = []
  const ambiguousKeys: string[] = []
  for (const issue of issues) {
    const existing = matches.get(issue.key)
    if (!existing) added.push(issue)
    else if (existing.length === 1) updated.push({ issue, item: existing[0] })
    else ambiguousKeys.push(issue.key)
  }
  return { added, updated, ambiguousKeys }
}
