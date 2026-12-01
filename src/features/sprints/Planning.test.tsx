import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createProject } from '../../domain/project'
import { createSprint } from '../../domain/sprint'
import type { Sprint, WorkItem } from '../../domain/types'
import { createWorkItem, emptyWorkItemInput } from '../../domain/workItem'
import { emptyData, loadData, saveData } from '../../repository/storage'
import { renderApp } from '../../test/renderApp'

const project = createProject({ name: 'Bike calculator', description: '' }, 'p1', 'T0')
const sprint = (id: string, name: string, state: Sprint['state']): Sprint => ({
  ...createSprint({ name, goal: 'G', startDate: '2026-11-16', endDate: '2026-11-22' }, 'p1', id),
  state,
})
const item = (id: string, title: string, sprintId: string | null = null): WorkItem => ({
  ...createWorkItem({ ...emptyWorkItemInput(), title }, 'p1', id, 'T1'),
  sprintId,
})

function stored(id: string) {
  const result = loadData()
  if (!result.ok) throw new Error('expected readable data')
  return result.data.workItems.find((w) => w.id === id)
}

const board = () => screen.getByRole('region', { name: 'Board' })
const cardTitles = () =>
  within(board())
    .queryAllByRole('heading', { level: 4 })
    .map((h) => h.textContent?.replace(/^(Story|Bug) /, ''))

beforeEach(() => {
  localStorage.clear()
  saveData({
    ...emptyData(),
    projects: [project],
    sprints: [sprint('s1', 'Sprint 1', 'active'), sprint('s2', 'Sprint 2', 'planned'), sprint('s0', 'Sprint 0', 'completed')],
    workItems: [item('w1', 'Export data'), item('w2', 'Fix crash', 's1'), item('w3', 'Old work', 's0')],
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Sprint planning', () => {
  it('offers only planned and active sprints, plus No sprint', () => {
    renderApp('/projects/p1/issues/w1?sprint=all')
    const options = within(screen.getByLabelText('Sprint'))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(options).toEqual(['No sprint', 'Sprint 1 (Active)', 'Sprint 2 (Planned)'])
  })

  it('assigns an item to a sprint and saves it', async () => {
    renderApp('/projects/p1/issues/w1?sprint=all')
    await userEvent.selectOptions(screen.getByLabelText('Sprint'), 'Sprint 2 (Planned)')
    expect(stored('w1')?.sprintId).toBe('s2')
    await userEvent.click(screen.getByRole('link', { name: 'Back to board' }))
    await userEvent.click(screen.getByRole('link', { name: 'Sprints' }))
    expect(within(screen.getByRole('region', { name: 'Upcoming sprints' })).getByRole('heading', { name: 'Sprint 2 Planned' }).closest('li')).toHaveTextContent(
      '1 item',
    )
  })

  it('removes an item from a sprint', async () => {
    renderApp('/projects/p1/issues/w2?sprint=all')
    await userEvent.selectOptions(screen.getByLabelText('Sprint'), 'No sprint')
    expect(stored('w2')?.sprintId).toBeNull()
  })

  it('shows a completed sprint on its items but does not let anything be reassigned to it', async () => {
    renderApp('/projects/p1/issues/w3?sprint=all')
    const select = screen.getByLabelText('Sprint')
    expect(select).toHaveDisplayValue('Sprint 0 (Completed)')
    expect(within(select).getByRole('option', { name: 'Sprint 0 (Completed)' })).toBeDisabled()
    await userEvent.click(screen.getByRole('link', { name: 'Back to board' }))
    await userEvent.click(screen.getByRole('link', { name: 'Export data' }))
    expect(
      within(screen.getByLabelText('Sprint')).queryByRole('option', { name: /Sprint 0/ }),
    ).not.toBeInTheDocument()
  })

  it('filters the board by sprint and by no sprint', async () => {
    const user = userEvent.setup()
    renderApp('/projects/p1?sprint=all')
    expect(cardTitles()).toEqual(['Export data', 'Fix crash', 'Old work'])

    await user.selectOptions(screen.getByLabelText('Show'), 'Sprint 1 (Active)')
    expect(cardTitles()).toEqual(['Fix crash'])
    expect(screen.getByRole('status')).toHaveTextContent('Showing 1 of 3 items.')

    await user.selectOptions(screen.getByLabelText('Show'), 'No sprint (product backlog)')
    expect(cardTitles()).toEqual(['Export data'])

    await user.click(screen.getByRole('button', { name: 'Show all' }))
    expect(cardTitles()).toHaveLength(3)
  })

  it('keeps the sprint filter in List view and returns to it from an issue', async () => {
    const user = userEvent.setup()
    const app = renderApp('/projects/p1?sprint=s1')
    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Show')).toHaveDisplayValue('Sprint 1 (Active)')
    const list = screen.getByRole('list', { name: 'Work items' })
    const issue = within(list).getByRole('link', { name: 'Fix crash' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(1)
    expect(list).toHaveTextContent('Status: Backlog')
    expect(list).toHaveTextContent('Sprint: Sprint 1')

    await user.click(issue)
    await user.click(screen.getByRole('link', { name: 'Back to list' }))
    expect(screen.getByLabelText('Show')).toHaveDisplayValue('Sprint 1 (Active)')
    expect(screen.getByRole('list', { name: 'Work items' })).toHaveTextContent('Fix crash')
    await user.selectOptions(screen.getByLabelText('Show'), 'Sprint 2 (Planned)')
    expect(screen.getByText('No work items match this sprint filter.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Board' }))
    expect(screen.getByLabelText('Show')).toHaveDisplayValue('Sprint 2 (Planned)')
    expect(screen.getByRole('button', { name: 'Board' })).toHaveAttribute('aria-pressed', 'true')
    app.unmount()

    renderApp('/projects/p1?sprint=none&view=list')
    expect(screen.getByRole('list', { name: 'Work items' })).toHaveTextContent('Export data')
  })

  it('filters the board and the list by SprintLab assignee', async () => {
    saveData({
      ...emptyData(),
      projects: [project],
      sprints: [sprint('s1', 'Sprint 1', 'active'), sprint('s2', 'Sprint 2', 'planned'), sprint('s0', 'Sprint 0', 'completed')],
      assignees: [{ id: 'a1', name: 'Jordan' }, { id: 'a2', name: 'Sam' }],
      workItems: [
        { ...item('w1', 'Export data'), assigneeId: 'a1' },
        { ...item('w2', 'Fix crash', 's1'), assigneeId: 'a2' },
        item('w3', 'Old work', 's0'),
      ],
    })
    const user = userEvent.setup()
    const app = renderApp('/projects/p1?sprint=all&assignee=missing')
    expect(screen.getByLabelText('Assignee')).toHaveDisplayValue('All assignees')
    expect(cardTitles()).toEqual(['Export data', 'Fix crash', 'Old work'])

    await user.selectOptions(screen.getByLabelText('Assignee'), 'Jordan')
    expect(cardTitles()).toEqual(['Export data'])
    expect(screen.getByRole('status')).toHaveTextContent('Showing 1 of 3 items.')

    await user.click(screen.getByRole('link', { name: 'Export data' }))
    await user.click(screen.getByRole('link', { name: 'Back to board' }))
    expect(screen.getByLabelText('Show')).toHaveDisplayValue('All items')
    expect(screen.getByLabelText('Assignee')).toHaveDisplayValue('Jordan')
    expect(cardTitles()).toEqual(['Export data'])

    await user.click(screen.getByRole('button', { name: 'List' }))
    const list = screen.getByRole('list', { name: 'Work items' })
    expect(within(list).getAllByRole('listitem')).toHaveLength(1)
    expect(list).toHaveTextContent('SprintLab assignee: Jordan')

    await user.selectOptions(screen.getByLabelText('Assignee'), 'No SprintLab assignee')
    expect(screen.getByRole('list', { name: 'Work items' })).toHaveTextContent('Old work')
    expect(screen.queryByText('No work items match this assignee filter.')).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Assignee'), 'Sam')
    await user.selectOptions(screen.getByLabelText('Show'), 'Sprint 2 (Planned)')
    expect(screen.getByText('No work items match these filters.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Show all' }))
    expect(screen.getByLabelText('Assignee')).toHaveDisplayValue('All assignees')
    expect(screen.getByLabelText('Show')).toHaveDisplayValue('All items')
    expect(within(screen.getByRole('list', { name: 'Work items' })).getAllByRole('listitem')).toHaveLength(3)
    app.unmount()
  })

  it('filters people whose ids are none and id:none separately', async () => {
    saveData({
      ...emptyData(),
      projects: [project],
      sprints: [sprint('s1', 'Sprint 1', 'active')],
      assignees: [{ id: 'none', name: 'Literal none' }, { id: 'id:none', name: 'Encoded none' }],
      workItems: [
        { ...item('w1', 'Export data'), assigneeId: 'none' },
        { ...item('w2', 'Fix crash'), assigneeId: 'id:none' },
      ],
    })
    const user = userEvent.setup()
    const app = renderApp('/projects/p1?sprint=all')
    const assigneeQuery = (name: string) =>
      new URL(screen.getByRole('link', { name }).getAttribute('href') ?? '', 'http://localhost').searchParams.get('assignee')

    await user.selectOptions(screen.getByLabelText('Assignee'), 'Literal none')
    expect(cardTitles()).toEqual(['Export data'])
    const literal = assigneeQuery('Export data')

    await user.selectOptions(screen.getByLabelText('Assignee'), 'Encoded none')
    expect(cardTitles()).toEqual(['Fix crash'])
    const encoded = assigneeQuery('Fix crash')
    expect(literal).not.toBe(encoded)

    app.unmount()
    const literalApp = renderApp(`/projects/p1?sprint=all&assignee=${encodeURIComponent(literal ?? '')}`)
    expect(screen.getByLabelText('Assignee')).toHaveDisplayValue('Literal none')
    expect(cardTitles()).toEqual(['Export data'])
    literalApp.unmount()
    renderApp(`/projects/p1?sprint=all&assignee=${encodeURIComponent(encoded ?? '')}`)
    expect(screen.getByLabelText('Assignee')).toHaveDisplayValue('Encoded none')
    expect(cardTitles()).toEqual(['Fix crash'])
  })

  it('filters a person whose id cannot be URL-encoded', async () => {
    const lone = '\uD800'
    saveData({
      ...emptyData(),
      projects: [project],
      sprints: [sprint('s1', 'Sprint 1', 'active')],
      assignees: [{ id: lone, name: 'Lone' }],
      workItems: [{ ...item('w1', 'Export data'), assigneeId: lone }],
    })
    const user = userEvent.setup()
    renderApp('/projects/p1?sprint=all')
    await user.selectOptions(screen.getByLabelText('Assignee'), 'Lone')
    expect(cardTitles()).toEqual(['Export data'])
    const href = screen.getByRole('link', { name: 'Export data' }).getAttribute('href') ?? ''
    expect(new URL(href, 'http://localhost').searchParams.get('assignee')).toBe('units:d800')
  })

  it('keeps All items when the assignee filter changes after Show all', async () => {
    saveData({
      ...emptyData(),
      projects: [project],
      sprints: [sprint('s1', 'Sprint 1', 'active'), sprint('s2', 'Sprint 2', 'planned'), sprint('s0', 'Sprint 0', 'completed')],
      assignees: [{ id: 'a1', name: 'Jordan' }, { id: 'a2', name: 'Sam' }],
      workItems: [
        { ...item('w1', 'Export data'), assigneeId: 'a1' },
        { ...item('w2', 'Fix crash', 's1'), assigneeId: 'a2' },
        item('w3', 'Old work', 's0'),
      ],
    })
    const user = userEvent.setup()
    renderApp('/projects/p1')
    expect(cardTitles()).toEqual(['Fix crash'])
    await user.click(screen.getByRole('button', { name: 'Show all' }))
    expect(screen.getByLabelText('Show')).toHaveDisplayValue('All items')
    await user.selectOptions(screen.getByLabelText('Assignee'), 'Jordan')
    expect(screen.getByLabelText('Show')).toHaveDisplayValue('All items')
    expect(cardTitles()).toEqual(['Export data'])
    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('Show')).toHaveDisplayValue('All items')
    expect(screen.getByRole('list', { name: 'Work items' })).toHaveTextContent('SprintLab assignee: Jordan')
  })

  it('reads the filter from the URL so it survives a reload', () => {
    renderApp('/projects/p1?sprint=s1')
    expect(screen.getByLabelText('Show')).toHaveDisplayValue('Sprint 1 (Active)')
    expect(cardTitles()).toEqual(['Fix crash'])
  })

  it('falls back to all items for an unknown sprint in the URL', () => {
    renderApp('/projects/p1?sprint=deleted')
    expect(screen.getByLabelText('Show')).toHaveDisplayValue('All items')
    expect(cardTitles()).toHaveLength(3)
  })

  it('keeps the sprint filter when returning after unassigning an issue', async () => {
    renderApp('/projects/p1/issues/w2?sprint=s1')
    await userEvent.selectOptions(screen.getByLabelText('Sprint'), 'No sprint')
    expect(screen.getByLabelText('Sprint')).toHaveFocus()
    await userEvent.click(screen.getByRole('link', { name: 'Back to board' }))
    expect(cardTitles()).toEqual([])
    expect(screen.getByLabelText('Show')).toHaveDisplayValue('Sprint 1 (Active)')
  })
})


describe('Focused workspace', () => {
  it('opens the active sprint board and keeps completed history collapsed on the Sprints page', async () => {
    renderApp('/projects/p1')
    expect(cardTitles()).toEqual(['Fix crash'])
    expect(screen.getByLabelText('Show')).toHaveDisplayValue('Sprint 1 (Active)')
    expect(screen.queryByRole('region', { name: 'Sprints' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('link', { name: 'Sprints' }))
    expect(screen.queryByRole('region', { name: 'Board' })).not.toBeInTheDocument()
    const current = screen.getByRole('region', { name: 'Sprints' })
    const upcoming = screen.getByRole('region', { name: 'Upcoming sprints' })
    expect(current.compareDocumentPosition(upcoming) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText('Completed sprints (1)').closest('details')).not.toHaveAttribute('open')
  })

  it('respects explicit All items on entry and after a reload', async () => {
    const first = renderApp('/projects/p1')
    await userEvent.click(screen.getByRole('button', { name: 'Show all' }))
    expect(cardTitles()).toHaveLength(3)
    first.unmount()
    renderApp('/projects/p1?sprint=all')
    expect(screen.getByLabelText('Show')).toHaveDisplayValue('All items')
    expect(cardTitles()).toHaveLength(3)
  })

  it('reveals a newly created unassigned item instead of losing it behind the active filter', async () => {
    const user = userEvent.setup()
    renderApp('/projects/p1')
    await user.click(screen.getByRole('button', { name: 'New work item' }))
    await user.type(screen.getByLabelText('Title (required)'), 'New idea')
    await user.click(screen.getByRole('button', { name: 'Create work item' }))
    expect(cardTitles()).toContain('New idea')
    expect(screen.getByLabelText('Show')).toHaveDisplayValue('No sprint (product backlog)')
    const result = loadData()
    expect(result.ok && result.data.workItems.find((work) => work.title === 'New idea')?.sprintId).toBeNull()
  })
})
