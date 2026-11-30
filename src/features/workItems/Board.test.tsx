import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createProject } from '../../domain/project'
import type { Status, WorkItem } from '../../domain/types'
import { createWorkItem, emptyWorkItemInput } from '../../domain/workItem'
import { emptyData, loadData, saveData } from '../../repository/storage'
import { storyPdfBlob } from '../../lib/storyPdf'
import { renderApp } from '../../test/renderApp'

// pdfmake itself is covered by src/lib/storyPdf.test.ts; here only the card wiring matters.
vi.mock('../../lib/storyPdf', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../lib/storyPdf')>()),
  storyPdfBlob: vi.fn(async () => new Blob(['%PDF-1.3'], { type: 'application/pdf' })),
}))

const project = createProject({ name: 'Bike calculator', description: '' }, 'p1', 'T0')

function item(id: string, title: string, status: Status): WorkItem {
  return { ...createWorkItem({ ...emptyWorkItemInput(), title }, 'p1', id, '2026-11-14T09:00:00.000Z'), status }
}

function storedItem(id: string) {
  const result = loadData()
  if (!result.ok) throw new Error('expected readable data')
  return result.data.workItems.find((w) => w.id === id)
}

const column = (name: string) => screen.getByRole('region', { name: new RegExp(`^${name}`) })

beforeEach(() => {
  localStorage.clear()
  saveData({
    ...emptyData(),
    projects: [project],
    workItems: [item('w1', 'Export data', 'backlog'), item('w2', 'Fix crash', 'in_progress')],
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Board', () => {
  it('shows five columns in workflow order with counts', () => {
    renderApp('/projects/p1')
    const board = screen.getByRole('region', { name: 'Board' })
    const headings = within(board).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(headings).toEqual(['Backlog (1)', 'Ready (0)', 'In Progress (1)', 'Review (0)', 'Done (0)'])
  })

  it('puts each item in the column matching its status', () => {
    renderApp('/projects/p1')
    expect(within(column('Backlog')).getByRole('heading', { name: 'Export data' })).toBeInTheDocument()
    expect(within(column('In Progress')).getByRole('heading', { name: 'Fix crash' })).toBeInTheDocument()
  })

  it('shows an empty state in columns with no items', () => {
    renderApp('/projects/p1')
    for (const name of ['Ready', 'Review', 'Done']) {
      expect(within(column(name)).getByText('No items')).toBeInTheDocument()
    }
    expect(within(column('Backlog')).queryByText('No items')).not.toBeInTheDocument()
  })

  it('moves an item from the issue page and saves the change', async () => {
    const user = userEvent.setup()
    vi.spyOn(Date.prototype, 'toISOString').mockReturnValue('2026-11-15T10:00:00.000Z')
    renderApp('/projects/p1')

    await user.click(screen.getByRole('link', { name: 'Export data' }))
    const status = screen.getByLabelText('Status')
    status.focus()
    await user.selectOptions(status, 'Review')
    expect(status).toHaveFocus()
    await user.click(screen.getByRole('link', { name: 'Back to board' }))

    expect(within(column('Review')).getByRole('heading', { name: 'Export data' })).toBeInTheDocument()
    expect(within(column('Backlog')).getByText('No items')).toBeInTheDocument()
    expect(storedItem('w1')).toMatchObject({ status: 'review', updatedAt: '2026-11-15T10:00:00.000Z' })
  })

  it('shows the imported Jira status as read-only text and falls back to the local status', () => {
    saveData({
      ...emptyData(),
      projects: [project],
      workItems: [
        { ...item('w1', 'Fix brakes', 'backlog'), jiraIssueKey: 'BIKE-53', jiraFields: [{ name: ' Status ', value: 'Needs triage' }] },
        item('w2', 'Local only', 'ready'),
      ],
    })
    renderApp('/projects/p1')
    expect(within(column('Backlog')).getByText('Jira issue: BIKE-53')).toBeInTheDocument()
    expect(within(column('Backlog')).getByText('Jira status: Needs triage')).toBeInTheDocument()
    expect(within(column('Backlog')).queryByRole('combobox')).not.toBeInTheDocument()
    expect(within(column('Ready')).getByText('Status: Ready')).toBeInTheDocument()
    expect(within(column('Ready')).queryByText(/Jira issue:/)).not.toBeInTheDocument()
  })

  it('can be operated by keyboard alone', async () => {
    const user = userEvent.setup()
    renderApp('/projects/p1')
    screen.getByRole('link', { name: 'Fix crash' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('heading', { name: /^Fix crash$/ })).toHaveFocus()
    expect(screen.getByLabelText('Status').tagName).toBe('SELECT')
  })

  it('keeps items moved to Done after a reload', async () => {
    const user = userEvent.setup()
    const { unmount } = renderApp('/projects/p1')
    await user.click(screen.getByRole('link', { name: 'Fix crash' }))
    await user.selectOptions(screen.getByLabelText('Status'), 'Done')
    unmount()
    renderApp('/projects/p1')
    expect(within(column('Done')).getByRole('heading', { name: 'Fix crash' })).toBeInTheDocument()
  })

  it('shows Jira comments on the issue page', async () => {
    const user = userEvent.setup()
    saveData({
      ...emptyData(),
      projects: [project],
      workItems: [
        { ...item('w1', 'Export data', 'backlog'), jiraComments: ['01/Jan/24 9:00 AM — Sam\nLooks good'] },
        item('w2', 'Fix crash', 'in_progress'),
      ],
    })
    renderApp('/projects/p1')

    await user.click(screen.getByRole('link', { name: 'Export data' }))
    expect(screen.getByRole('heading', { name: 'Jira comments' })).toBeInTheDocument()
    expect(screen.getByText(/Looks good/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Acceptance criteria', level: 3 })).toBeInTheDocument()
    expect(screen.getByText('No acceptance criteria yet.')).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Back to board' }))
    await user.click(screen.getByRole('link', { name: 'Fix crash' }))
    expect(screen.queryByRole('heading', { name: 'Jira comments' })).not.toBeInTheDocument()
  })

  it('keeps the status when an item is edited', async () => {
    const user = userEvent.setup()
    renderApp('/projects/p1')
    await user.click(screen.getByRole('link', { name: 'Fix crash' }))
    await user.click(screen.getByRole('button', { name: 'Edit issue' }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(storedItem('w2')?.status).toBe('in_progress')
  })
})

describe('Story export', () => {
  beforeEach(() => {
    vi.mocked(storyPdfBlob).mockClear()
    saveData({
      ...emptyData(),
      projects: [project],
      assignees: [{ id: 'a1', name: 'Alex Kim' }],
      workItems: [{ ...item('w3', 'Fix login', 'in_progress'), jiraIssueKey: 'PROJ-12', assigneeId: 'a1', acceptanceCriteria: ['Session survives reload'] }],
    })
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  })

  it('downloads the story as a PDF named assignee-ticket-title', async () => {
    const user = userEvent.setup()
    const names: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download)
    })
    renderApp('/projects/p1/issues/w3?sprint=all')
    const exportButton = screen.getByRole('button', { name: 'Export Fix login as PDF' })
    expect(exportButton.closest('details')).toBeNull()
    expect(exportButton).toHaveTextContent('Export')
    await user.click(exportButton)
    expect(await screen.findByText('Exported alex-kim-proj-12-fix-login.pdf.')).toHaveAttribute('role', 'status')
    expect(names).toEqual(['alex-kim-proj-12-fix-login.pdf'])
    expect(vi.mocked(storyPdfBlob).mock.calls[0][0]).toMatchObject({
      heading: '[PROJ-12] Fix login',
      criteria: ['Session survives reload'],
    })
    expect((vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob).type).toBe('application/pdf')
  })

  it('ignores another export while a PDF is being prepared, so each result is reported', async () => {
    const user = userEvent.setup()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    let finishFirst: (blob: Blob) => void = () => {}
    vi.mocked(storyPdfBlob).mockImplementationOnce(() => new Promise<Blob>((resolve) => (finishFirst = resolve)))
    renderApp('/projects/p1/issues/w3?sprint=all')
    const exportButton = screen.getByRole('button', { name: 'Export Fix login as PDF' })
    await user.click(exportButton)
    await user.click(exportButton)
    expect(storyPdfBlob).toHaveBeenCalledTimes(1)
    finishFirst(new Blob(['%PDF-1.3'], { type: 'application/pdf' }))
    expect(await screen.findByText('Exported alex-kim-proj-12-fix-login.pdf.')).toBeInTheDocument()
    await user.click(exportButton)
    expect(storyPdfBlob).toHaveBeenCalledTimes(2)
  })

  it('says so when the PDF cannot be created', async () => {
    const user = userEvent.setup()
    vi.mocked(storyPdfBlob).mockRejectedValueOnce(new Error('chunk failed'))
    renderApp('/projects/p1/issues/w3?sprint=all')
    await user.click(screen.getByRole('button', { name: 'Export Fix login as PDF' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t create the PDF for “Fix login”.')
  })
})
