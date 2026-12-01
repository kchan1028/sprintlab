import { describe, expect, it } from 'vitest'
import { planJiraImport } from './jiraImportPlan'
import { createSprint } from './sprint'
import type { SprintState } from './types'
import { createWorkItem, emptyWorkItemInput } from './workItem'

const issue = { key: 'BIKE-1', fields: [], input: { title: 'Fix brakes' } }
const item = createWorkItem({
  ...emptyWorkItemInput(),
  title: 'Old summary',
  description: 'Jira issue bike-1\n\nOld description',
}, 'p1', 'w1', 'now')

describe('planJiraImport', () => {
  it('matches legacy keys without regard to case and only in the selected project', () => {
    const other = { ...item, id: 'w2', projectId: 'p2', jiraIssueKey: issue.key }
    expect(planJiraImport([issue], [item, other], 'p1', [])).toEqual({
      added: [], updated: [{ issue, item, status: item.status }], ambiguousKeys: [], newStatuses: [],
    })
    expect(planJiraImport([issue], [other], 'p1', [])).toEqual({
      added: [{ ...issue, importedStatus: 'backlog' }], updated: [], ambiguousKeys: [], newStatuses: [],
    })
  })

  it.each<SprintState>(['completed', 'active', 'planned'])('uses the effective status for a %s sprint', (state) => {
    const sprint = createSprint({
      name: 'Sprint', goal: '', startDate: '2026-11-16', endDate: '2026-11-22',
    }, 'p1', 's1')
    const assigned = { ...item, sprintId: sprint.id, status: 'done' as const }
    const reimport = { ...issue, status: 'in_progress' as const }
    const plan = planJiraImport([reimport], [assigned], 'p1', [{ ...sprint, state }])
    expect(plan.updated).toEqual([{
      issue: reimport,
      item: assigned,
      status: state === 'completed' ? 'done' : 'in_progress',
    }])
  })

  it('treats a replace as all new issues and ignores existing matches', () => {
    const duplicate = { ...item, id: 'w2', jiraIssueKey: issue.key }
    const plan = planJiraImport([issue], [item, duplicate], 'p1', [], [], true)
    expect(plan.ambiguousKeys).toEqual([])
    expect(plan.updated).toEqual([])
    expect(plan.added).toEqual([{ ...issue, importedStatus: 'backlog' }])
  })

  it('prefers stored keys over editable descriptions and flags duplicate matches', () => {
    const stored = { ...item, id: 'w2', jiraIssueKey: issue.key, description: 'Edited' }
    expect(planJiraImport([issue], [item, stored], 'p1', [])).toEqual({
      added: [], updated: [], ambiguousKeys: [issue.key], newStatuses: [],
    })
    expect(planJiraImport([issue], [{ ...item, jiraIssueKey: 'BIKE-2' }], 'p1', [])).toEqual({
      added: [{ ...issue, importedStatus: 'backlog' }], updated: [], ambiguousKeys: [], newStatuses: [],
    })
  })
})
