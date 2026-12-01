import { describe, expect, it } from 'vitest'
import {
  assignWorkItem,
  assignableSprints,
  filterToParam,
  matchesAssignee,
  assigneeFilterFromSelect,
  assigneeSelectValue,
  matchesFilter,
  assigneeParam,
  parseAssigneeFilter,
  parseSprintFilter,
} from './planning'
import { createSprint } from './sprint'
import type { Sprint } from './types'
import { createWorkItem, emptyWorkItemInput } from './workItem'

const sprint = (id: string, state: Sprint['state'], projectId = 'p1'): Sprint => ({
  ...createSprint({ name: id, goal: 'G', startDate: '2026-11-16', endDate: '2026-11-22' }, projectId, id),
  state,
})
const item = (sprintId: string | null = null) => ({
  ...createWorkItem({ ...emptyWorkItemInput(), title: 'T' }, 'p1', 'w1', 'T1'),
  sprintId,
})

describe('assignableSprints', () => {
  it('lists planned and active sprints of the project only', () => {
    const list = [sprint('done', 'completed'), sprint('plan', 'planned'), sprint('act', 'active'), sprint('other', 'active', 'p2')]
    expect(assignableSprints(list, 'p1').map((s) => s.id)).toEqual(['act', 'plan'])
  })
})

describe('assignWorkItem', () => {
  it('assigns to a planned or active sprint and updates updatedAt', () => {
    for (const state of ['planned', 'active'] as const) {
      const result = assignWorkItem(item(), sprint('s1', state), 'T2')
      expect(result).toEqual({ ok: true, item: { ...item(), sprintId: 's1', updatedAt: 'T2' } })
    }
  })

  it('removes from a sprint with null', () => {
    expect(assignWorkItem(item('s1'), null, 'T2')).toMatchObject({ ok: true, item: { sprintId: null, updatedAt: 'T2' } })
  })

  it('returns the same item when nothing changes', () => {
    const it1 = item('s1')
    const result = assignWorkItem(it1, sprint('s1', 'active'), 'T2')
    expect(result.ok && result.item).toBe(it1)
  })

  it('refuses a completed sprint', () => {
    expect(assignWorkItem(item(), sprint('Sprint 1', 'completed'), 'T2')).toEqual({
      ok: false,
      reason: '“Sprint 1” is completed, so work can’t be added to it.',
    })
  })

  it('refuses a sprint from another project', () => {
    expect(assignWorkItem(item(), sprint('s9', 'active', 'p2'), 'T2').ok).toBe(false)
  })
})

describe('filters', () => {
  const sprints = [sprint('s1', 'active')]

  it('parses and serializes URL values', () => {
    expect(parseSprintFilter(null, sprints)).toEqual({ kind: 'all' })
    expect(parseSprintFilter('none', sprints)).toEqual({ kind: 'none' })
    expect(parseSprintFilter('s1', sprints)).toEqual({ kind: 'sprint', sprintId: 's1' })
    expect(parseSprintFilter('deleted', sprints)).toEqual({ kind: 'all' })
    expect(filterToParam({ kind: 'all' })).toBe('all')
    expect(filterToParam({ kind: 'none' })).toBe('none')
    expect(filterToParam({ kind: 'sprint', sprintId: 's1' })).toBe('s1')
  })

  it('matches items to filters', () => {
    expect(matchesFilter(item(), { kind: 'all' })).toBe(true)
    expect(matchesFilter(item(), { kind: 'none' })).toBe(true)
    expect(matchesFilter(item('s1'), { kind: 'none' })).toBe(false)
    expect(matchesFilter(item('s1'), { kind: 'sprint', sprintId: 's1' })).toBe(true)
    expect(matchesFilter(item('s2'), { kind: 'sprint', sprintId: 's1' })).toBe(false)
  })

  it('parses a SprintLab assignee and matches only that person', () => {
    const people = [{ id: 'a1' }]
    const assigned = { ...item(), assigneeId: 'a1' }
    const cleared = { ...item(), assigneeId: null }
    expect(parseAssigneeFilter(null, people)).toEqual({ kind: 'all' })
    expect(parseAssigneeFilter('none', people)).toEqual({ kind: 'none' })
    expect(parseAssigneeFilter('a1', people)).toEqual({ kind: 'assignee', assigneeId: 'a1' })
    expect(parseAssigneeFilter('missing', people)).toEqual({ kind: 'all' })
    const both = [{ id: 'none' }, { id: 'id:none' }, { id: 'all' }]
    expect(parseAssigneeFilter('none', both)).toEqual({ kind: 'none' })
    const fromUrl = (assigneeId: string) => {
      const params = new URLSearchParams()
      params.set('assignee', assigneeParam(assigneeId))
      return params.get('assignee')
    }
    expect(fromUrl('none')).not.toBe(fromUrl('id:none'))
    expect(parseAssigneeFilter(fromUrl('none'), both)).toEqual({ kind: 'assignee', assigneeId: 'none' })
    expect(parseAssigneeFilter(fromUrl('id:none'), both)).toEqual({ kind: 'assignee', assigneeId: 'id:none' })
    expect(parseAssigneeFilter(fromUrl('all'), both)).toEqual({ kind: 'assignee', assigneeId: 'all' })
    expect(parseAssigneeFilter('all', both)).toEqual({ kind: 'assignee', assigneeId: 'all' })
    expect(parseAssigneeFilter('id:none', both)).toEqual({ kind: 'assignee', assigneeId: 'none' })
    expect(parseAssigneeFilter('id:none', [{ id: 'a1' }])).toEqual({ kind: 'all' })
    expect(parseAssigneeFilter('id:none', [{ id: 'id:none' }])).toEqual({ kind: 'all' })
    expect(parseAssigneeFilter(fromUrl('id:none'), [{ id: 'id:none' }])).toEqual({ kind: 'assignee', assigneeId: 'id:none' })
    const lone = '\uD800'
    expect(assigneeParam(lone)).toBe('units:d800')
    expect(assigneeParam(`a${lone}b`)).toBe('units:0061d8000062')
    expect(assigneeParam('units:d800')).toBe(`id:${encodeURIComponent('units:d800')}`)
    expect(parseAssigneeFilter(fromUrl(lone), [{ id: lone }])).toEqual({ kind: 'assignee', assigneeId: lone })
    expect(parseAssigneeFilter('units:d800', [{ id: lone }])).toEqual({ kind: 'assignee', assigneeId: lone })
    expect(parseAssigneeFilter('units:d800', [{ id: 'units:d800' }])).toEqual({ kind: 'all' })
    expect(parseAssigneeFilter(fromUrl('units:d800'), [{ id: 'units:d800' }, { id: lone }])).toEqual({
      kind: 'assignee',
      assigneeId: 'units:d800',
    })
    expect(fromUrl('units:d800')).not.toBe(fromUrl(lone))
    expect(parseAssigneeFilter('units:zz', [{ id: lone }])).toEqual({ kind: 'all' })
    expect(parseAssigneeFilter('units:', [{ id: lone }])).toEqual({ kind: 'all' })
    expect(parseAssigneeFilter(fromUrl('👍'), [{ id: '👍' }])).toEqual({ kind: 'assignee', assigneeId: '👍' })
    expect(assigneeSelectValue({ kind: 'assignee', assigneeId: 'all' })).toBe('person:all')
    expect(assigneeSelectValue({ kind: 'none' })).toBe('none')
    expect(assigneeFilterFromSelect('person:none')).toEqual({ kind: 'assignee', assigneeId: 'none' })
    expect(assigneeFilterFromSelect('none')).toEqual({ kind: 'none' })
    expect(assigneeFilterFromSelect('all')).toEqual({ kind: 'all' })
    expect(matchesAssignee(assigned, { kind: 'assignee', assigneeId: 'a1' })).toBe(true)
    expect(matchesAssignee(item(), { kind: 'assignee', assigneeId: 'a1' })).toBe(false)
    expect(matchesAssignee(cleared, { kind: 'none' })).toBe(true)
    expect(matchesAssignee(assigned, { kind: 'none' })).toBe(false)
    expect(matchesAssignee(assigned, { kind: 'all' })).toBe(true)
  })
})
