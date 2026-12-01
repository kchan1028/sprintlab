import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createProject } from '../../domain/project'
import { createSprint } from '../../domain/sprint'
import type { AppData } from '../../domain/types'
import { createWorkItem, emptyWorkItemInput } from '../../domain/workItem'
import { emptyData, loadData, saveData } from '../../repository/storage'
import { axeViolations } from '../../test/axe'
import { renderApp } from '../../test/renderApp'

const p1 = createProject({ name: 'Bike calculator', description: '' }, 'p1', 'T')
const p2 = createProject({ name: 'Keep me', description: '' }, 'p2', 'T')
const current: AppData = {
  ...emptyData(),
  projects: [p1, p2],
  workItems: [
    createWorkItem({ ...emptyWorkItemInput(), title: 'One' }, 'p1', 'w1', 'T'),
    createWorkItem({ ...emptyWorkItemInput(), title: 'Two' }, 'p1', 'w2', 'T'),
    createWorkItem({ ...emptyWorkItemInput(), title: 'Other' }, 'p2', 'w3', 'T'),
  ],
  sprints: [createSprint({ name: 'S', goal: 'G', startDate: '2026-11-16', endDate: '2026-11-22' }, 'p1', 's1')],
}
const backup: AppData = {
  ...emptyData(),
  projects: [createProject({ name: 'From backup', description: '' }, 'b1', 'T')],
}

function stored() {
  const result = loadData()
  if (!result.ok) throw new Error('expected readable data')
  return result.data
}

const file = (data: unknown, name = 'backup.json') =>
  new File([typeof data === 'string' ? data : JSON.stringify(data)], name, { type: 'application/json' })

beforeEach(() => {
  localStorage.clear()
  saveData(current)
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Deleting a project', () => {
  it('explains what will be deleted and changes nothing on cancel', async () => {
    const user = userEvent.setup()
    renderApp('/projects/p1')
    await user.click(screen.getByRole('button', { name: 'Delete project' }))
    expect(screen.getByRole('region', { name: 'Delete “Bike calculator”?' })).toHaveTextContent(
      'its 2 work items and 1 sprint',
    )
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Delete project' })).toHaveFocus()
    expect(stored()).toEqual(current)
  })

  it('deletes the project with its items and sprints, then confirms on the projects page', async () => {
    const user = userEvent.setup()
    renderApp('/projects/p1')
    await user.click(screen.getByRole('button', { name: 'Delete project' }))
    await user.click(screen.getByRole('button', { name: 'Delete project' }))

    expect(stored()).toEqual({ ...current, projects: [p2], workItems: [current.workItems[2]], sprints: [] })
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Deleted “Bike calculator” with 2 work items and 1 sprint.')
    expect(status).toHaveFocus()
    expect(screen.getByRole('link', { name: 'Keep me' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Bike calculator' })).not.toBeInTheDocument()
  })

  it('offers a download before deleting', async () => {
    const user = userEvent.setup()
    renderApp('/projects/p1')
    await user.click(screen.getByRole('button', { name: 'Delete project' }))
    await user.click(screen.getByRole('button', { name: 'Download a copy first' }))
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob
    expect(JSON.parse(await blob.text())).toEqual(current)
  })
})

describe('Export', () => {
  it('downloads all data as JSON and says what was saved', async () => {
    renderApp('/data')
    await userEvent.click(screen.getByRole('button', { name: 'Download all data' }))
    const blob = vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob
    expect(JSON.parse(await blob.text())).toEqual(current)
    expect(screen.getByRole('status')).toHaveTextContent(/Downloaded sprintlab-backup-\d{4}-\d{2}-\d{2}\.json with 2 projects, 3 work items and 1 sprint\./)
  })
})

describe('Import', () => {
  it('previews a valid backup and replaces data only after confirmation', async () => {
    const user = userEvent.setup()
    renderApp('/data')
    await user.upload(screen.getByLabelText('Backup file (.json)'), file(backup, 'old-backup.json'))

    const panel = await screen.findByRole('region', { name: 'Replace your data with old-backup.json?' })
    expect(panel).toHaveTextContent('The file contains 1 project, 0 work items and 0 sprints.')
    expect(panel).toHaveTextContent('what’s here now (2 projects, 3 work items and 1 sprint)')
    expect(stored()).toEqual(current)

    await user.click(screen.getByRole('button', { name: 'Replace my data' }))
    expect(stored()).toEqual(backup)
    await waitFor(() => expect(screen.getByRole('status')).toHaveFocus())
    expect(screen.getByRole('status')).toHaveTextContent('Imported old-backup.json: 1 project, 0 work items and 0 sprints.')
  })

  it('changes nothing when the import is cancelled', async () => {
    const user = userEvent.setup()
    renderApp('/data')
    await user.upload(screen.getByLabelText('Backup file (.json)'), file(backup))
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(stored()).toEqual(current)
    expect(screen.getByLabelText('Backup file (.json)')).toHaveFocus()
  })

  it.each([
    ['not JSON', 'oops', /isn’t a valid SprintLab backup/],
    ['the wrong kind of JSON', { hello: 'world' }, /isn’t a valid SprintLab backup/],
    ['a newer version', { ...backup, schemaVersion: 99 }, /newer version/],
    ['a dangling reference', { ...backup, workItems: [{ ...current.workItems[0], projectId: 'gone' }] }, /inconsistent/],
  ])('rejects %s with a clear message and leaves data unchanged', async (_label, content, message) => {
    const user = userEvent.setup()
    renderApp('/data')
    await user.upload(screen.getByLabelText('Backup file (.json)'), file(content, 'bad.json'))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('bad.json wasn’t imported.')
    expect(alert).toHaveTextContent(message)
    expect(alert).toHaveTextContent('Your current data hasn’t changed.')
    expect(screen.queryByRole('button', { name: 'Replace my data' })).not.toBeInTheDocument()
    expect(stored()).toEqual(current)
  })

  it('refuses an oversized file without reading it', async () => {
    const user = userEvent.setup()
    renderApp('/data')
    const big = file(backup, 'huge.json')
    Object.defineProperty(big, 'size', { value: 6 * 1024 * 1024 })
    const read = vi.spyOn(big, 'text')
    await user.upload(screen.getByLabelText('Backup file (.json)'), big)
    expect(await screen.findByRole('alert')).toHaveTextContent('huge.json wasn’t imported. This file is larger than 5 MB')
    expect(read).not.toHaveBeenCalled()
    expect(stored()).toEqual(current)
  })

  it('round-trips: an exported file imports back to the same data', async () => {
    const user = userEvent.setup()
    renderApp('/data')
    await user.click(screen.getByRole('button', { name: 'Download all data' }))
    const exported = await (vi.mocked(URL.createObjectURL).mock.calls[0][0] as Blob).text()
    saveData(emptyData())
    await user.upload(screen.getByLabelText('Backup file (.json)'), file(exported))
    await user.click(await screen.findByRole('button', { name: 'Replace my data' }))
    expect(stored()).toEqual(current)
  })
})

describe('accessibility of the new screens', () => {
  it('data page, import confirmation and delete panel have no axe violations', async () => {
    const user = userEvent.setup()
    const { unmount } = renderApp('/data')
    expect(await axeViolations()).toEqual([])
    await user.upload(screen.getByLabelText('Backup file (.json)'), file(backup))
    await screen.findByRole('button', { name: 'Replace my data' })
    expect(await axeViolations()).toEqual([])
    unmount()
    renderApp('/projects/p1')
    await user.click(screen.getByRole('button', { name: 'Delete project' }))
    expect(await axeViolations()).toEqual([])
  })
})

describe('Jira CSV import', () => {
  const jiraFile = () => new File(
    ['Summary,Issue key,Issue Type,Status\nFix brakes,BIKE-53,Bug,Done'],
    'issues.csv',
    { type: 'text/csv' },
  )

  it('persists custom and repeated Jira fields through reimport and displays them on the issue page', async () => {
    const user = userEvent.setup()
    const { unmount } = renderApp('/data')
    const input = screen.getByLabelText('Jira CSV file (.csv)')
    const confirm = () => user.click(screen.getByRole('button', { name: 'Import Jira issues' }))

    await user.upload(input, new File([
      'Summary,Issue key,Labels,Labels,Custom field (Risk),Reporter\n' +
      'Import all fields,BIKE-88,frontend,urgent,"Requires review\nBefore rollout",Avery',
    ], 'jira.csv'))
    await user.selectOptions(await screen.findByLabelText('Destination project'), 'p1')
    await confirm()

    const imported = stored().workItems.find((item) => item.jiraIssueKey === 'BIKE-88')!
    expect(imported.jiraFields).toEqual([
      { name: 'Summary', value: 'Import all fields' },
      { name: 'Issue key', value: 'BIKE-88' },
      { name: 'Labels', value: 'frontend' },
      { name: 'Labels', value: 'urgent' },
      { name: 'Custom field (Risk)', value: 'Requires review\nBefore rollout' },
      { name: 'Reporter', value: 'Avery' },
    ])

    await user.upload(input, new File([
      'Summary,Issue key,Labels,Reporter\nImport all fields,BIKE-88,backend,',
    ], 'jira.csv'))
    await screen.findByRole('heading', { name: /ready to import/ })
    await confirm()
    expect(stored().workItems.find((item) => item.id === imported.id)?.jiraFields).toEqual([
      { name: 'Summary', value: 'Import all fields' },
      { name: 'Issue key', value: 'BIKE-88' },
      { name: 'Labels', value: 'backend' },
      { name: 'Reporter', value: '' },
      { name: 'Custom field (Risk)', value: 'Requires review\nBefore rollout' },
    ])

    unmount()
    renderApp(`/projects/p1/issues/${imported.id}`)
    const jiraFields = screen.getByText('Jira fields')
    await user.click(jiraFields)
    expect(screen.getByText('Custom field (Risk)')).toBeVisible()
    expect(screen.getByText('Requires review Before rollout')).toBeVisible()
    expect(screen.getByText('backend')).toBeVisible()
  })

  it('keeps SprintLab and Jira assignees independently on reimport', async () => {
    const user = userEvent.setup()
    renderApp('/data')
    await user.type(screen.getByLabelText('Assignee name'), 'Jordan')
    await user.click(screen.getByRole('button', { name: 'Add assignee' }))

    const csv = screen.getByLabelText('Jira CSV file (.csv)')
    await user.upload(csv, new File(['Summary,Issue key,Assignee\nFix brakes,BIKE-53,Avery'], 'jira.csv'))
    await user.selectOptions(await screen.findByLabelText('Destination project'), 'p1')
    await user.click(screen.getByRole('button', { name: 'Import Jira issues' }))

    await user.click(screen.getByRole('link', { name: 'Projects' }))
    await user.click(screen.getByRole('link', { name: 'Bike calculator' }))
    await user.click(screen.getByRole('link', { name: 'Fix brakes' }))
    await user.click(screen.getByRole('button', { name: 'Edit issue' }))
    const assignee = stored().assignees![0]
    await user.selectOptions(screen.getByLabelText('SprintLab assignee'), assignee.id)
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await user.click(screen.getByRole('link', { name: 'Back to board' }))
    expect(screen.getByText('SprintLab assignee: Jordan')).toBeInTheDocument()
    expect(screen.getByText('Jira issue: BIKE-53')).toBeInTheDocument()
    expect(screen.getByText('Jira assignee: Avery')).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: 'Your data' }))
    await user.upload(screen.getByLabelText('Jira CSV file (.csv)'), new File(
      ['Summary,Issue key,Assignee\nFix brakes,BIKE-53,Taylor'], 'jira.csv',
    ))
    await user.selectOptions(await screen.findByLabelText('Destination project'), 'p1')
    await user.click(screen.getByRole('button', { name: 'Import Jira issues' }))
    expect(stored().workItems.find((item) => item.jiraIssueKey === 'BIKE-53')).toMatchObject({
      assigneeId: assignee.id,
      jiraAssignee: 'Taylor',
    })
  })

  it.each([
    ['Title,Key\nFix brakes,BIKE-53', /needs Jira’s Summary and Issue key/],
    ['', /contains no issues/],
  ])('shows an error without opening a preview for invalid or empty CSV', async (csv, message) => {
    const user = userEvent.setup()
    renderApp('/data')
    await user.upload(
      screen.getByLabelText('Jira CSV file (.csv)'),
      new File([csv], 'issues.csv', { type: 'text/csv' }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.queryByRole('button', { name: 'Import Jira issues' })).not.toBeInTheDocument()
    expect(stored()).toEqual(current)
  })

  it('creates and reuses project columns for Jira statuses with no matching name', async () => {
    const user = userEvent.setup()
    renderApp('/data')
    await user.upload(
      screen.getByLabelText('Jira CSV file (.csv)'),
      new File([
        'Summary,Issue key,Status,Status Category\n' +
        'Review it,BIKE-61,Code Review,In Progress\n' +
        'Custom flow,BIKE-62,Waiting on vendor,In Progress\n' +
        'Fresh,BIKE-63,To Do,To Do\n' +
        'Odd one,BIKE-64,Mystery,\n' +
        'Approved invoice,BIKE-66,Reconciled,Done\n' +
        'Odd flow,BIKE-65,In Review,To Do\n',
      ], 'statuses.csv', { type: 'text/csv' }),
    )
    await screen.findByText(/6 issues ready to import/)
    await user.selectOptions(screen.getByLabelText('Destination project'), 'p2')
    expect(screen.getByText(/This import will add statuses to/)).toHaveTextContent('Code Review, Waiting on vendor, To Do, Mystery, Reconciled, In Review')
    await user.click(screen.getByRole('button', { name: 'Import Jira issues' }))
    const imported = stored()
    const statuses = imported.projects.find((project) => project.id === 'p2')?.customStatuses
    expect(statuses?.map(({ name, category }) => [name, category])).toEqual([
      ['Code Review', 'review'], ['Waiting on vendor', 'in_progress'], ['To Do', 'backlog'],
      ['Mystery', 'backlog'], ['Reconciled', 'done'], ['In Review', 'backlog'],
    ])
    expect(imported.workItems.filter((item) => item.projectId === 'p2' && item.jiraIssueKey).map(({ status }) => status))
      .toEqual(statuses?.map(({ id }) => id))
    expect(imported.projects.find((project) => project.id === 'p1')?.customStatuses).toBeUndefined()

    await user.upload(screen.getByLabelText('Jira CSV file (.csv)'), new File([
      'Summary,Issue key,Status\nNew title,BIKE-62,  waiting on Vendor  \n',
    ], 'again.csv', { type: 'text/csv' }))
    await screen.findByText(/1 issue ready to import/)
    expect(screen.queryByText(/This import will add/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Import Jira issues' }))
    expect(stored().workItems).toContainEqual(expect.objectContaining({
      jiraIssueKey: 'BIKE-62', status: statuses?.[1].id, title: 'New title',
    }))
    expect(stored().projects.find((project) => project.id === 'p2')?.customStatuses).toEqual(statuses)

    await user.click(screen.getByRole('link', { name: 'Projects' }))
    expect(screen.getByRole('progressbar', { name: 'Project work for Keep me' })).toHaveValue(1)
    await user.click(screen.getByRole('link', { name: 'Keep me' }))
    const column = screen.getByRole('region', { name: /Waiting on vendor/ })
    expect(within(column).getByRole('heading', { name: 'New title' })).toBeInTheDocument()
    await user.click(within(column).getByRole('link', { name: 'New title' }))
    await user.selectOptions(screen.getByLabelText('Status'), 'done')
    await user.click(screen.getByRole('link', { name: 'Back to board' }))
    expect(within(screen.getByRole('region', { name: /^Done/ })).getByText('Jira status: waiting on Vendor')).toBeInTheDocument()
    expect(stored().workItems.find((item) => item.jiraIssueKey === 'BIKE-62')?.status).toBe('done')
  })

  it('previews and appends items only to the selected project after confirmation', async () => {
    const user = userEvent.setup()
    renderApp('/data')
    const input = screen.getByLabelText('Jira CSV file (.csv)')
    await user.upload(input, jiraFile())
    expect(await screen.findByText('1 issue ready to import from issues.csv')).toBeInTheDocument()
    const confirm = screen.getByRole('button', { name: 'Import Jira issues' })
    expect(confirm).toBeDisabled()
    await user.selectOptions(screen.getByLabelText('Destination project'), 'p2')
    expect(stored()).toEqual(current)
    expect(await axeViolations()).toEqual([])
    confirm.focus()
    await user.keyboard('{Enter}')
    expect(stored()).toEqual({
      ...current,
      workItems: [...current.workItems, expect.objectContaining({
        title: 'Fix brakes', type: 'bug', projectId: 'p2', status: 'done',
        description: 'Jira issue BIKE-53', sprintId: null,
      })],
    })
    const jiraSection = within(screen.getByRole('region', { name: 'Import from Jira' }))
    const confirmation = jiraSection.getByRole('status')
    expect(confirmation).toBeVisible()
    expect(confirmation).toHaveTextContent('Added 1 and updated 0.')
    await waitFor(() => expect(input).toHaveFocus())

    await user.upload(input, jiraFile())
    expect(await jiraSection.findByLabelText('Destination project')).toBeInTheDocument()
    expect(jiraSection.queryByRole('status')).not.toBeInTheDocument()
  })

  it('deletes every work item in the project and imports the file as new items', async () => {
    const user = userEvent.setup()
    const assigned = { ...current.workItems[0], sprintId: 's1', assigneeId: 'a1', jiraIssueKey: 'BIKE-53' }
    saveData({
      ...current,
      assignees: [{ id: 'a1', name: 'Jordan' }],
      workItems: [assigned, current.workItems[1], current.workItems[2]],
    })
    renderApp('/data')
    await user.upload(
      screen.getByLabelText('Jira CSV file (.csv)'),
      new File(['Summary,Issue key,Status\nNew brakes,BIKE-53,Done'], 'issues.csv', { type: 'text/csv' }),
    )
    await user.selectOptions(await screen.findByLabelText('Destination project'), 'p1')
    await user.click(screen.getByRole('button', { name: 'Delete all and reimport' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete all work items in Bike calculator?' })
    expect(dialog).toHaveTextContent('This removes 2 work items')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(dialog).not.toHaveAttribute('open')
    expect(stored().workItems.map((item) => item.id)).toEqual(['w1', 'w2', 'w3'])

    await user.click(screen.getByRole('button', { name: 'Delete all and reimport' }))
    await user.click(screen.getByRole('button', { name: 'Delete all work items and import' }))
    const saved = stored()
    expect(saved.sprints).toEqual(current.sprints)
    expect(saved.assignees).toEqual([{ id: 'a1', name: 'Jordan' }])
    expect(saved.workItems.map((item) => item.projectId)).toEqual(['p2', 'p1'])
    expect(saved.workItems.find((item) => item.projectId === 'p2')?.id).toBe('w3')
    expect(saved.workItems.find((item) => item.projectId === 'p1')).toMatchObject({
      title: 'New brakes',
      jiraIssueKey: 'BIKE-53',
      sprintId: null,
      status: 'done',
    })
    expect(saved.workItems.find((item) => item.projectId === 'p1')?.id).not.toBe('w1')
    expect(screen.getByRole('status')).toHaveTextContent('Deleted 2 work items in Bike calculator and imported issues.csv. Added 1.')
  })

  it('deletes the project named in the confirmation when the destination changes', async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 })
    renderApp('/data')
    await user.upload(
      screen.getByLabelText('Jira CSV file (.csv)'),
      new File(['Summary,Issue key,Status\nNew brakes,BIKE-53,Done'], 'issues.csv', { type: 'text/csv' }),
    )
    await user.selectOptions(await screen.findByLabelText('Destination project'), 'p1')
    await user.click(screen.getByRole('button', { name: 'Delete all and reimport' }))
    const dialog = screen.getByRole('dialog', { name: 'Delete all work items in Bike calculator?' })
    await user.selectOptions(screen.getByLabelText('Destination project'), 'p2')
    expect(dialog).toHaveTextContent('Bike calculator')
    await user.click(within(dialog).getByRole('button', { name: 'Delete all work items and import' }))
    const saved = stored()
    expect(saved.workItems.find((item) => item.projectId === 'p2')?.id).toBe('w3')
    expect(saved.workItems.filter((item) => item.projectId === 'p1')).toHaveLength(1)
    expect(saved.workItems.find((item) => item.projectId === 'p1')).toMatchObject({ title: 'New brakes' })
    expect(screen.getByRole('status')).toHaveTextContent('Deleted 2 work items in Bike calculator')
  })

  it('names statuses in the replace confirmation that the merge preview skips', async () => {
    const user = userEvent.setup()
    const completedItem = { ...current.workItems[0], sprintId: 's1', status: 'done' as const, jiraIssueKey: 'BIKE-53' }
    saveData({
      ...current,
      sprints: [{ ...current.sprints[0], state: 'completed' }],
      workItems: [completedItem, current.workItems[1]],
    })
    renderApp('/data')
    await user.upload(
      screen.getByLabelText('Jira CSV file (.csv)'),
      new File(['Summary,Issue key,Status\nNew brakes,BIKE-53,Waiting on vendor'], 'issues.csv', { type: 'text/csv' }),
    )
    await user.selectOptions(await screen.findByLabelText('Destination project'), 'p1')
    expect(screen.queryByText(/This import will add/)).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Delete all and reimport' }))
    expect(screen.getByRole('dialog', { name: 'Delete all work items in Bike calculator?' })).toHaveTextContent('This adds Waiting on vendor')
  })

  it('updates the title and preserves the status of an item in a completed sprint', async () => {
    const user = userEvent.setup()
    const completedItem = { ...current.workItems[0], sprintId: 's1', status: 'done' as const, jiraIssueKey: 'BIKE-53' }
    saveData({
      ...current,
      sprints: [{ ...current.sprints[0], state: 'completed' }],
      workItems: [completedItem, ...current.workItems.slice(1)],
    })
    renderApp('/data')
    await user.upload(
      screen.getByLabelText('Jira CSV file (.csv)'),
      new File(['Summary,Issue key,Status\nFix brakes,BIKE-53,In Progress'], 'issues.csv', { type: 'text/csv' }),
    )
    await user.selectOptions(await screen.findByLabelText('Destination project'), 'p1')
    expect(screen.getByText(/Items in completed sprints keep their current status/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Import Jira issues' }))
    expect(stored().workItems[0]).toEqual({
      ...completedItem, title: 'Fix brakes', updatedAt: expect.any(String),
      jiraFields: [
        { name: 'Summary', value: 'Fix brakes' },
        { name: 'Issue key', value: 'BIKE-53' },
        { name: 'Status', value: 'In Progress' },
      ],
    })
  })

  it('drops status notices for an item that keeps its status in a completed sprint', async () => {
    const user = userEvent.setup()
    const completedItem = { ...current.workItems[0], sprintId: 's1', status: 'done' as const, jiraIssueKey: 'BIKE-53' }
    saveData({ ...current, sprints: [{ ...current.sprints[0], state: 'completed' }], workItems: [completedItem, ...current.workItems.slice(1)] })
    renderApp('/data')
    await user.upload(
      screen.getByLabelText('Jira CSV file (.csv)'),
      new File(['Summary,Issue key,Status,Status Category\nFix brakes,BIKE-53,Review,To Do'], 'issues.csv', { type: 'text/csv' }),
    )
    const notices = () => screen.queryByRole('list', { name: 'Statuses placed by Jira’s Status Category' })
    expect(await screen.findByRole('list', { name: 'Statuses placed by Jira’s Status Category' })).toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Destination project'), 'p1')
    expect(notices()).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Import Jira issues' }))
    expect(stored().workItems[0].status).toBe('done')
  })

  it('updates legacy Jira items in place and preserves fields omitted on reimport', async () => {
    const user = userEvent.setup()
    const legacy = {
      ...current.workItems[0], description: 'Jira issue BIKE-53\n\nOld text',
      acceptanceCriteria: ['Stops safely'], sprintId: 's1',
    }
    const otherProject = { ...current.workItems[2], jiraIssueKey: 'BIKE-53' }
    saveData({ ...current, workItems: [legacy, current.workItems[1], otherProject] })
    renderApp('/data')
    const upload = (csv: string) => user.upload(
      screen.getByLabelText('Jira CSV file (.csv)'),
      new File([csv], 'issues.csv', { type: 'text/csv' }),
    )

    await upload('Summary,Issue key,Description,Status\nFix brakes,bike-53,New text,Done\nCheck tires,BIKE-54,,')
    await user.selectOptions(await screen.findByLabelText('Destination project'), 'p1')
    expect(screen.getByText('1 to add and 1 to update.')).toBeInTheDocument()
    expect(stored().workItems[0]).toEqual(legacy)
    await user.click(screen.getByRole('button', { name: 'Import Jira issues' }))
    const imported = stored()
    expect(imported.workItems).toHaveLength(4)
    expect(imported.workItems[0]).toEqual({
      ...legacy,
      jiraIssueKey: 'BIKE-53', title: 'Fix brakes', description: 'Jira issue bike-53\n\nNew text',
      jiraFields: [
        { name: 'Summary', value: 'Fix brakes' },
        { name: 'Issue key', value: 'bike-53' },
        { name: 'Description', value: 'New text' },
        { name: 'Status', value: 'Done' },
      ],
      status: 'done', updatedAt: expect.any(String),
    })
    expect(imported.workItems[2]).toEqual(otherProject)

    await upload('Summary,Issue key\nRetest brakes,BIKE-53')
    expect(await screen.findByText('0 to add and 1 to update.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Import Jira issues' }))
    expect(stored().workItems).toHaveLength(4)
    expect(stored().workItems[0]).toEqual({
      ...imported.workItems[0], title: 'Retest brakes', updatedAt: expect.any(String),
      jiraFields: [
        { name: 'Summary', value: 'Retest brakes' },
        { name: 'Issue key', value: 'BIKE-53' },
        { name: 'Description', value: 'New text' },
        { name: 'Status', value: 'Done' },
      ],
    })
  })

  it('stores Jira comments apart from the description and replaces them on reimport', async () => {
    const user = userEvent.setup()
    const notes = 'Keep my notes\n\nJira comments\n\nOld text'
    const seeded = { ...current.workItems[0], description: notes, jiraIssueKey: 'BIKE-53' }
    saveData({ ...current, workItems: [seeded, ...current.workItems.slice(1)] })
    renderApp('/data')
    const upload = (csv: string) => user.upload(
      screen.getByLabelText('Jira CSV file (.csv)'),
      new File([csv], 'issues.csv', { type: 'text/csv' }),
    )
    const confirm = async () => {
      expect(await screen.findByText(/0 to add and 1 to update/)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Import Jira issues' }))
    }

    await upload(
      'Summary,Issue key,Comment,Comment\n' +
      'Fix brakes,BIKE-53,01/Jan/24 9:00 AM;;Looks good,"01/Jan/24 9:00 AM;Sam;Second comment"\n',
    )
    await user.selectOptions(await screen.findByLabelText('Destination project'), 'p1')
    await confirm()
    expect(stored().workItems[0]).toMatchObject({
      description: notes,
      jiraComments: [
        '01/Jan/24 9:00 AM\nLooks good',
        '01/Jan/24 9:00 AM — Sam\nSecond comment',
      ],
    })

    await upload('Summary,Issue key,Comment\nFix brakes,BIKE-53,"02/Jan/24 9:00 AM;Sam;Shorter"\n')
    await confirm()
    expect(stored().workItems[0]).toMatchObject({
      description: notes,
      jiraComments: ['02/Jan/24 9:00 AM — Sam\nShorter'],
    })

    await upload('Summary,Issue key\nFix brakes,BIKE-53\n')
    await confirm()
    expect(stored().workItems[0].jiraComments).toEqual(['02/Jan/24 9:00 AM — Sam\nShorter'])
    expect(stored().workItems[0].description).toBe(notes)

    await upload('Summary,Issue key,Comment\nFix brakes,BIKE-53,\n')
    await confirm()
    expect(stored().workItems[0].jiraComments).toEqual([])
    expect(stored().workItems[0].description).toBe(notes)
  })

  it('stores Jira acceptance criteria on the work item and keeps them when the column is absent', async () => {
    const user = userEvent.setup()
    const seeded = {
      ...current.workItems[0],
      description: 'Keep my notes',
      acceptanceCriteria: ['Hand written'],
      jiraIssueKey: 'BIKE-53',
    }
    saveData({ ...current, workItems: [seeded, ...current.workItems.slice(1)] })
    renderApp('/data')
    const upload = (csv: string) => user.upload(
      screen.getByLabelText('Jira CSV file (.csv)'),
      new File([csv], 'issues.csv', { type: 'text/csv' }),
    )
    const confirm = async () => {
      expect(await screen.findByText(/0 to add and 1 to update/)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Import Jira issues' }))
    }

    await upload(
      'Summary,Issue key,Description,Custom field (Acceptance Criteria)\n' +
      'Fix brakes,BIKE-53,New text,"* Stops safely\n* Keeps the notes"\n',
    )
    await user.selectOptions(await screen.findByLabelText('Destination project'), 'p1')
    await confirm()
    expect(stored().workItems[0]).toMatchObject({
      description: 'Jira issue BIKE-53\n\nNew text',
      acceptanceCriteria: ['Stops safely', 'Keeps the notes'],
    })
    expect(stored().workItems[0].description).not.toContain('Stops safely')

    await upload('Summary,Issue key\nFix brakes,BIKE-53\n')
    await confirm()
    expect(stored().workItems[0].acceptanceCriteria).toEqual(['Stops safely', 'Keeps the notes'])

    await upload('Summary,Issue key,Acceptance Criteria\nFix brakes,BIKE-53,\n')
    await confirm()
    expect(stored().workItems[0].acceptanceCriteria).toEqual([])
  })

  it('blocks an import when the destination has duplicate matches for a Jira key', async () => {
    const user = userEvent.setup()
    const duplicates = {
      ...current,
      workItems: current.workItems.map((item) => ({ ...item, description: 'Jira issue BIKE-53' })),
    }
    saveData(duplicates)
    renderApp('/data')
    await user.upload(screen.getByLabelText('Jira CSV file (.csv)'), jiraFile())
    await user.selectOptions(await screen.findByLabelText('Destination project'), 'p1')
    expect(screen.getByText(/multiple work items for BIKE-53/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Import Jira issues' })).toBeDisabled()
    expect(stored()).toEqual(duplicates)
  })

  it('discards the preview on cancel and allows selecting the same file again', async () => {
    const user = userEvent.setup()
    renderApp('/data')
    const input = screen.getByLabelText('Jira CSV file (.csv)')
    const csv = jiraFile()
    await user.upload(input, csv)
    await user.click(await screen.findByRole('button', { name: 'Cancel Jira import' }))
    expect(input).toHaveFocus()
    expect(stored()).toEqual(current)
    await user.upload(input, csv)
    expect(await screen.findByRole('button', { name: 'Import Jira issues' })).toBeInTheDocument()
  })
})
