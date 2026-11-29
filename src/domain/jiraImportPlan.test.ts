import { describe, expect, it } from 'vitest'
import { planJiraImport } from './jiraImportPlan'
import { createWorkItem, emptyWorkItemInput } from './workItem'

const issue = { key: 'BIKE-1', input: { title: 'Fix brakes' } }
const item = createWorkItem({
  ...emptyWorkItemInput(),
  title: 'Old summary',
  description: 'Jira issue bike-1\n\nOld description',
}, 'p1', 'w1', 'now')

describe('planJiraImport', () => {
  it('matches legacy keys without regard to case and only in the selected project', () => {
    const other = { ...item, id: 'w2', projectId: 'p2', jiraIssueKey: issue.key }
    expect(planJiraImport([issue], [item, other], 'p1')).toEqual({
      added: [], updated: [{ issue, item }], ambiguousKeys: [],
    })
    expect(planJiraImport([issue], [other], 'p1')).toEqual({
      added: [issue], updated: [], ambiguousKeys: [],
    })
  })

  it('prefers stored keys over editable descriptions and flags duplicate matches', () => {
    const stored = { ...item, id: 'w2', jiraIssueKey: issue.key, description: 'Edited' }
    expect(planJiraImport([issue], [item, stored], 'p1')).toEqual({
      added: [], updated: [], ambiguousKeys: [issue.key],
    })
    expect(planJiraImport([issue], [{ ...item, jiraIssueKey: 'BIKE-2' }], 'p1')).toEqual({
      added: [issue], updated: [], ambiguousKeys: [],
    })
  })
})
