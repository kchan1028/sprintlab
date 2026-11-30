import { expect, test, type Page } from '@playwright/test'

// @covers src/features/data/**
// @covers src/features/workItems/**
// @covers src/domain/jiraCsv.ts
// @covers src/domain/workItem.ts
// @covers src/domain/types.ts
// @covers src/state/appReducer.ts
// @covers src/repository/validate.ts

const NOW = '2026-11-01T00:00:00.000Z'

function project(id: string, name: string) {
  return { id, name, description: '', createdAt: NOW, updatedAt: NOW }
}

function workItem(overrides: Record<string, unknown>) {
  return {
    id: 'w1',
    projectId: 'p1',
    type: 'story',
    title: 'Old brakes',
    description: '',
    priority: 'medium',
    acceptanceCriteria: [] as string[],
    status: 'backlog',
    sprintId: null as string | null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

async function seed(page: Page, data: unknown) {
  await page.addInitScript((stored) => {
    if (!sessionStorage.getItem('assignee-seeded')) {
      localStorage.setItem('sprintlab:data', stored)
      sessionStorage.setItem('assignee-seeded', '1')
    }
  }, JSON.stringify(data))
}

async function stored(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('sprintlab:data') ?? 'null'))
}

async function uploadCsv(page: Page, contents: string) {
  await page.getByLabel('Jira CSV file (.csv)').setInputFiles({
    name: 'issues.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(contents, 'utf8'),
  })
}

async function uploadBackup(page: Page, name: string, data: unknown) {
  await page.getByLabel('Backup file (.json)').setInputFiles({
    name,
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data), 'utf8'),
  })
}

function card(page: Page, title: string) {
  return page.getByRole('region', { name: /^Backlog/ }).getByRole('listitem').filter({ hasText: title })
}

test('@smoke a SprintLab assignee can be saved and shown on a work item', async ({ page }) => {
  await page.goto('/data')
  await expect(page.getByText('Download a JSON backup (0 projects, 0 work items and 0 sprints).')).toBeVisible()
  const assignees = page.getByRole('region', { name: 'SprintLab assignees' })
  await expect(assignees.getByRole('button', { name: 'Add assignee' })).toBeDisabled()

  await page.getByRole('link', { name: 'Projects', exact: true }).click()
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByLabel('Name (required)').fill('Brakes')
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByRole('link', { name: 'Your data', exact: true }).click()
  await expect(page.getByText('Download a JSON backup (1 project, 0 work items and 0 sprints).')).toBeVisible()

  await assignees.getByLabel('Assignee name').fill(' Jordan ')
  await assignees.getByRole('button', { name: 'Add assignee' }).click()
  await expect(page.getByRole('status')).toHaveText('Added Jordan to SprintLab assignees.')
  await expect(assignees.getByRole('listitem')).toHaveText('Jordan')
  await expect(assignees.getByLabel('Assignee name')).toHaveValue('')
  await expect(page.getByText('Download a JSON backup (1 project, 0 work items, 0 sprints and 1 assignee).')).toBeVisible()
  await page.reload()
  await expect(assignees.getByRole('listitem')).toHaveText('Jordan')

  await page.getByRole('link', { name: 'Projects', exact: true }).click()
  await page.getByRole('link', { name: 'Brakes' }).click()
  await page.getByRole('button', { name: 'New work item' }).click()
  await page.getByLabel('SprintLab assignee').selectOption({ label: 'Jordan' })
  await page.getByLabel('Title (required)').fill('Fix brakes')
  await page.getByRole('button', { name: 'Create work item', exact: true }).click()
  const brakes = card(page, 'Fix brakes')
  await expect(brakes.getByText('SprintLab assignee: Jordan')).toBeVisible()
  await expect(brakes.getByText(/Jira assignee/)).toHaveCount(0)

  await page.reload()
  await expect(card(page, 'Fix brakes').getByText('SprintLab assignee: Jordan')).toBeVisible()
  const saved = await stored(page)
  expect(saved.assignees).toEqual([{ id: saved.workItems[0].assigneeId, name: 'Jordan' }])
  expect(saved.workItems[0]).toMatchObject({ title: 'Fix brakes', assigneeId: saved.assignees[0].id })
  expect(saved.workItems[0].jiraAssignee).toBeUndefined()
})

test('an item can stay unassigned, then take and clear a SprintLab assignee', async ({ page }) => {
  await page.goto('/data')
  const assignees = page.getByRole('region', { name: 'SprintLab assignees' })
  await assignees.getByLabel('Assignee name').fill('   ')
  await expect(assignees.getByRole('button', { name: 'Add assignee' })).toBeDisabled()
  await expect(assignees.getByRole('listitem')).toHaveCount(0)

  await page.getByRole('link', { name: 'Projects', exact: true }).click()
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByLabel('Name (required)').fill('Brakes')
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByRole('link', { name: 'Brakes' }).click()
  await page.getByRole('button', { name: 'New work item' }).click()
  await expect(page.getByLabel('SprintLab assignee')).toHaveValue('')
  await page.getByRole('link', { name: 'Add an assignee in Your data' }).click()
  await expect(assignees.getByRole('heading', { name: 'SprintLab assignees' })).toBeVisible()

  await assignees.getByLabel('Assignee name').fill('Avery')
  await assignees.getByRole('button', { name: 'Add assignee' }).click()
  await assignees.getByLabel('Assignee name').fill('Jordan')
  await assignees.getByRole('button', { name: 'Add assignee' }).click()
  await expect(assignees.getByRole('listitem')).toHaveText(['Avery', 'Jordan'])

  await page.getByRole('link', { name: 'Projects', exact: true }).click()
  await page.getByRole('link', { name: 'Brakes' }).click()
  await page.getByRole('button', { name: 'New work item' }).click()
  await expect(page.getByRole('link', { name: 'Add an assignee in Your data' })).toHaveCount(0)
  await page.getByLabel('Title (required)').fill('Loose bolt')
  await page.getByRole('button', { name: 'Create work item', exact: true }).click()
  const bolt = card(page, 'Loose bolt')
  await expect(bolt.getByText(/SprintLab assignee/)).toHaveCount(0)

  await bolt.getByRole('link', { name: 'Loose bolt', exact: true }).click()
  await page.getByRole('button', { name: 'Edit issue', exact: true }).click()
  const select = page.getByLabel('SprintLab assignee')
  await expect(select.locator('option:checked')).toHaveText('Unassigned')
  await select.selectOption({ label: 'Avery' })
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(bolt.getByText('SprintLab assignee: Avery')).toBeVisible()

  await bolt.getByRole('link', { name: 'Loose bolt', exact: true }).click()
  await page.getByRole('button', { name: 'Edit issue', exact: true }).click()
  await expect(page.getByLabel('SprintLab assignee').locator('option:checked')).toHaveText('Avery')
  await page.getByLabel('SprintLab assignee').selectOption({ label: 'Jordan' })
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(bolt.getByText('SprintLab assignee: Jordan')).toBeVisible()

  await bolt.getByRole('link', { name: 'Loose bolt', exact: true }).click()
  await page.getByRole('button', { name: 'Edit issue', exact: true }).click()
  await page.getByLabel('SprintLab assignee').selectOption({ label: 'Unassigned' })
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(bolt.getByText(/SprintLab assignee/)).toHaveCount(0)
  const saved = await stored(page)
  expect(saved.workItems.find((item: { title: string }) => item.title === 'Loose bolt').assigneeId).toBeNull()
  expect(saved.assignees.map((person: { name: string }) => person.name)).toEqual(['Avery', 'Jordan'])
})

test('@smoke a Jira assignee stays independent of the SprintLab assignee', async ({ page }) => {
  await seed(page, {
    schemaVersion: 1,
    projects: [project('p1', 'Bike calculator')],
    assignees: [{ id: 'a1', name: 'Jordan' }],
    workItems: [],
    sprints: [],
  })
  await page.goto('/data')
  await uploadCsv(page, 'Summary,Issue key,Assignee\nFix brakes,BIKE-53,Avery\nCheck tires,BIKE-54,')
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported issues.csv into Bike calculator. Added 2 and updated 0.')

  await page.goto('/projects/p1')
  const brakes = card(page, 'Fix brakes')
  const tires = card(page, 'Check tires')
  await expect(brakes.getByText('Jira assignee: Avery')).toBeVisible()
  await expect(brakes.getByText(/SprintLab assignee/)).toHaveCount(0)
  await expect(tires.getByText('Jira assignee: Unassigned')).toBeVisible()

  await brakes.getByRole('link', { name: 'Fix brakes', exact: true }).click()
  await page.getByRole('button', { name: 'Edit issue', exact: true }).click()
  await page.getByLabel('SprintLab assignee').selectOption({ label: 'Jordan' })
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(brakes.getByText('SprintLab assignee: Jordan')).toBeVisible()
  await expect(brakes.getByText('Jira assignee: Avery')).toBeVisible()

  await page.goto('/data')
  await uploadCsv(page, 'Summary,Issue key,Assignee\nFix brakes,BIKE-53,Taylor')
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported issues.csv into Bike calculator. Added 0 and updated 1.')
  await page.goto('/projects/p1')
  await expect(card(page, 'Fix brakes').getByText('SprintLab assignee: Jordan')).toBeVisible()
  await expect(card(page, 'Fix brakes').getByText('Jira assignee: Taylor')).toBeVisible()
  await expect(card(page, 'Check tires').getByText('Jira assignee: Unassigned')).toBeVisible()

  await page.goto('/data')
  await uploadCsv(page, 'Summary,Issue key\nRetest brakes,BIKE-53')
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await page.goto('/projects/p1')
  await expect(card(page, 'Retest brakes').getByText('SprintLab assignee: Jordan')).toBeVisible()
  await expect(card(page, 'Retest brakes').getByText('Jira assignee: Taylor')).toBeVisible()

  await page.goto('/data')
  await uploadCsv(page, 'Summary,Issue key,Assignee\nRetest brakes,BIKE-53,')
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await page.goto('/projects/p1')
  const retested = card(page, 'Retest brakes')
  await expect(retested.getByText('SprintLab assignee: Jordan')).toBeVisible()
  await expect(retested.getByText('Jira assignee: Unassigned')).toBeVisible()

  const saved = await stored(page)
  expect(saved.workItems.find((item: { jiraIssueKey: string }) => item.jiraIssueKey === 'BIKE-53')).toMatchObject({
    title: 'Retest brakes',
    assigneeId: 'a1',
    jiraAssignee: null,
  })
  expect(saved.workItems.find((item: { jiraIssueKey: string }) => item.jiraIssueKey === 'BIKE-54')).toMatchObject({
    title: 'Check tires',
    jiraAssignee: null,
  })
  expect(saved.workItems.find((item: { jiraIssueKey: string }) => item.jiraIssueKey === 'BIKE-54').assigneeId).toBeUndefined()
  expect(saved.assignees).toEqual([{ id: 'a1', name: 'Jordan' }])
})

test('a backup keeps assignees and is refused when they are missing or duplicated', async ({ page }) => {
  const current = {
    schemaVersion: 1,
    projects: [project('p1', 'Keep me')],
    workItems: [],
    sprints: [],
  }
  await seed(page, current)
  await page.goto('/data')
  const before = await stored(page)

  await uploadBackup(page, 'blank.json', {
    ...current,
    assignees: [{ id: 'a1', name: '   ' }],
  })
  await expect(page.getByRole('alert')).toHaveText(
    'blank.json wasn’t imported. This file isn’t a valid SprintLab backup. It may be damaged, edited, or a different kind of file. Your current data hasn’t changed.',
  )
  expect(await stored(page)).toEqual(before)

  await uploadBackup(page, 'duplicates.json', {
    ...current,
    assignees: [
      { id: 'a1', name: 'Jordan' },
      { id: 'a1', name: 'Avery' },
    ],
  })
  await expect(page.getByRole('alert')).toHaveText(
    'duplicates.json wasn’t imported. This backup is inconsistent: Two assignees share the id “a1”. Your current data hasn’t changed.',
  )
  expect(await stored(page)).toEqual(before)

  await uploadBackup(page, 'dangling.json', {
    ...current,
    assignees: [{ id: 'a1', name: 'Jordan' }],
    workItems: [workItem({ title: 'Fix brakes', assigneeId: 'missing' })],
  })
  await expect(page.getByRole('alert')).toHaveText(
    'dangling.json wasn’t imported. This backup is inconsistent: Work item “Fix brakes” points to an assignee that isn’t in the file. Your current data hasn’t changed.',
  )
  expect(await stored(page)).toEqual(before)
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Keep me' })).toBeVisible()

  await page.goto('/data')
  const replacement = {
    schemaVersion: 1,
    projects: [project('p9', 'Imported bikes')],
    assignees: [
      { id: 'a9', name: 'Riley' },
      { id: 'a8', name: 'Sam' },
    ],
    workItems: [workItem({
      id: 'w9',
      projectId: 'p9',
      title: 'Imported brakes',
      assigneeId: 'a9',
      jiraAssignee: 'Quinn',
    })],
    sprints: [],
  }
  await uploadBackup(page, 'people.json', replacement)
  await expect(page.getByRole('heading', { name: 'Replace your data with people.json?' })).toBeVisible()
  await expect(page.getByText('The file contains 1 project, 1 work item, 0 sprints and 2 assignees.')).toBeVisible()
  await expect(page.getByText('It will replace what’s here now (1 project, 0 work items and 0 sprints).')).toBeVisible()
  await page.getByRole('button', { name: 'Replace my data' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported people.json: 1 project, 1 work item, 0 sprints and 2 assignees.')
  await expect(page.getByRole('region', { name: 'SprintLab assignees' }).getByRole('listitem')).toHaveText(['Riley', 'Sam'])

  await page.goto('/projects/p9')
  const imported = card(page, 'Imported brakes')
  await expect(imported.getByText('SprintLab assignee: Riley')).toBeVisible()
  await expect(imported.getByText('Jira assignee: Quinn')).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('link', { name: 'Keep me' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Imported bikes' })).toBeVisible()
})

test('a stored assignee that is no longer in the list is labeled unknown until someone replaces it', async ({ page }) => {
  await seed(page, {
    schemaVersion: 1,
    projects: [project('p1', 'Bike calculator')],
    assignees: [{ id: 'a1', name: 'Jordan' }],
    workItems: [workItem({ title: 'Mystery', assigneeId: 'gone', jiraAssignee: null })],
    sprints: [],
  })
  await page.goto('/projects/p1')
  const mystery = card(page, 'Mystery')
  await expect(mystery.getByText('SprintLab assignee: Unknown assignee')).toBeVisible()
  await expect(mystery.getByText('Jira assignee: Unassigned')).toBeVisible()

  await mystery.getByRole('link', { name: 'Mystery', exact: true }).click()
  await page.getByRole('button', { name: 'Edit issue', exact: true }).click()
  const select = page.getByLabel('SprintLab assignee')
  await expect(select).toHaveValue('gone')
  await expect(select.locator('option:checked')).toHaveText('Unknown assignee')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit issue', exact: true })).toBeFocused()
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(mystery.getByText('SprintLab assignee: Unknown assignee')).toBeVisible()
  expect((await stored(page)).workItems[0].assigneeId).toBe('gone')

  await mystery.getByRole('link', { name: 'Mystery', exact: true }).click()
  await page.getByRole('button', { name: 'Edit issue', exact: true }).click()
  await page.getByLabel('SprintLab assignee').selectOption({ label: 'Jordan' })
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(mystery.getByText('SprintLab assignee: Jordan')).toBeVisible()
  await expect(mystery.getByText('Unknown assignee')).toHaveCount(0)
  expect((await stored(page)).workItems[0]).toMatchObject({ assigneeId: 'a1', jiraAssignee: null })
})
