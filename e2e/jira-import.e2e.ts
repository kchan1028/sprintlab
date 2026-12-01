import { expect, test, type Page } from '@playwright/test'

// @covers src/features/data/**
// @covers src/features/projects/ProjectsPage.tsx
// @covers src/features/workItems/Board.tsx
// @covers src/features/workItems/WorkItemPage.tsx
// @covers src/index.css
// @covers src/domain/jiraCsv.ts
// @covers src/domain/jiraImportPlan.ts
// @covers src/domain/types.ts
// @covers src/state/appReducer.ts
// @covers src/repository/validate.ts

const NOW = '2026-11-01T00:00:00.000Z'

const ISSUES = [
  '\uFEFFSummary,Issue key,Issue Type,Priority,Status,Description\r\n',
  '"Fix ""front"", brake",BIKE-1,Bug,Highest,In Progress,Pad is worn\r\n',
  'Check tires,BIKE-2,Task,Unknown,Done,\r\n',
].join('')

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

function appData(overrides: { projects?: unknown[]; workItems?: unknown[]; sprints?: unknown[] } = {}) {
  return {
    schemaVersion: 1,
    projects: overrides.projects ?? [],
    workItems: overrides.workItems ?? [],
    sprints: overrides.sprints ?? [],
  }
}

const activeSprint = {
  id: 's1',
  projectId: 'p1',
  name: 'Sprint 1',
  goal: 'Ship brakes',
  startDate: '2026-11-16',
  endDate: '2026-11-22',
  state: 'active',
  review: '',
  retro: { wentWell: '', toImprove: '', actions: '' },
}

async function seed(page: Page, data: unknown) {
  const raw = JSON.stringify(data)
  await page.addInitScript((stored) => {
    if (!sessionStorage.getItem('jira-seeded')) {
      localStorage.setItem('sprintlab:data', stored)
      sessionStorage.setItem('jira-seeded', '1')
    }
  }, raw)
  return raw
}

async function storedRaw(page: Page) {
  return page.evaluate(() => localStorage.getItem('sprintlab:data'))
}

async function uploadCsv(page: Page, name: string, contents: string | Buffer) {
  await page.getByLabel('Jira CSV file (.csv)').setInputFiles({
    name,
    mimeType: 'text/csv',
    buffer: typeof contents === 'string' ? Buffer.from(contents, 'utf8') : contents,
  })
}

test('@smoke Projects opens the Jira importer', async ({ page }) => {
  await page.goto('/')
  const open = page.getByRole('button', { name: 'Import from Jira' })
  const newProject = page.getByRole('button', { name: 'New project' })
  await expect(open).toHaveAttribute('aria-expanded', 'false')
  await expect(open).toHaveAttribute('aria-controls', 'jira-import')
  await expect(page.locator('.header-actions')).toHaveCSS('display', 'flex')
  const openBox = await open.boundingBox()
  const newBox = await newProject.boundingBox()
  expect(openBox).not.toBeNull()
  expect(newBox).not.toBeNull()
  expect(Math.abs((openBox!.y + openBox!.height / 2) - (newBox!.y + newBox!.height / 2))).toBeLessThan(4)
  expect(newBox!.x).toBeGreaterThan(openBox!.x + openBox!.width)
  await expect(page.getByRole('heading', { name: 'Import from Jira' })).toHaveCount(0)
  await expect(page.locator('#jira-import')).toHaveCount(0)
  await open.click()
  await expect(open).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByRole('heading', { name: 'Import from Jira' })).toBeVisible()
  const jira = page.locator('#jira-import')
  await expect(jira).toBeVisible()
  await expect(page.getByText('Create a project with New project, then import its first issues.')).toBeVisible()
  await expect(jira.getByRole('link', { name: 'Create a project' })).toHaveCount(0)
  await open.click()
  await expect(open).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('heading', { name: 'Import from Jira' })).toHaveCount(0)
  await expect(page.locator('#jira-import')).toHaveCount(0)
})

test('Your data still links to create a project when none exist', async ({ page }) => {
  await page.goto('/data')
  const jira = page.getByRole('region', { name: 'Import from Jira' })
  await expect(jira.getByRole('link', { name: 'Create a project' })).toHaveAttribute('href', '/')
  await expect(jira.getByText('Create a project with New project, then import its first issues.')).toHaveCount(0)
})

test('@smoke Projects imports a Jira CSV after New project closes the importer', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Import from Jira' }).click()
  await expect(page.getByText('Create a project with New project, then import its first issues.')).toBeVisible()

  await page.getByRole('button', { name: 'New project' }).click()
  await expect(page.getByRole('heading', { name: 'Import from Jira' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Import from Jira' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'New project' })).toBeVisible()

  await page.getByLabel('Name (required)').fill('E2E project')
  await page.getByRole('button', { name: 'Create project' }).click()
  await expect(page.getByRole('link', { name: 'E2E project' })).toBeVisible()
  const reopen = page.getByRole('button', { name: 'Import from Jira' })
  await expect(reopen).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('heading', { name: 'Import from Jira' })).toHaveCount(0)

  await reopen.click()
  const jira = page.locator('#jira-import')
  await expect(jira.getByText('Create a project with New project, then import its first issues.')).toHaveCount(0)
  const file = page.getByLabel('Jira CSV file (.csv)')
  await expect(file).toBeVisible()
  await expect(file).toHaveCSS('min-width', '0px')
  const fillsField = await file.evaluate((el) => {
    const parent = el.parentElement
    if (!parent) return false
    return Math.abs(el.getBoundingClientRect().width - parent.getBoundingClientRect().width) < 2
  })
  expect(fillsField).toBe(true)
  await page.setViewportSize({ width: 320, height: 700 })
  const staysInside = await file.evaluate((el) => {
    const section = el.closest('#jira-import')
    if (!section) return false
    return el.getBoundingClientRect().right <= section.getBoundingClientRect().right + 1
  })
  expect(staysInside).toBe(true)
  await page.setViewportSize({ width: 1280, height: 720 })

  await uploadCsv(page, 'issues.csv', ISSUES)
  await expect(page.getByRole('heading', { name: '2 issues ready to import from issues.csv' })).toBeVisible()
  const confirm = page.getByRole('button', { name: 'Import Jira issues' })
  await expect(confirm).toBeDisabled()
  await page.getByLabel('Destination project').selectOption({ label: 'E2E project' })
  await expect(page.getByText('2 to add and 0 to update.')).toBeVisible()
  await confirm.click()
  await expect(jira.getByRole('status')).toHaveText('Imported issues.csv into E2E project. Added 2 and updated 0.')
  await expect(file).toBeFocused()

  const saved = JSON.parse((await storedRaw(page)) ?? 'null')
  expect(saved.workItems.map((item: { jiraIssueKey: string }) => item.jiraIssueKey)).toEqual(['BIKE-1', 'BIKE-2'])

  await page.getByRole('link', { name: 'E2E project' }).click()
  await expect(page.getByRole('heading', { name: 'Fix "front", brake' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Check tires' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Fix "front", brake' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Check tires' })).toBeVisible()
})

test('@smoke a Jira CSV import adds issues to the chosen project and keeps them after reload', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByLabel('Name (required)').fill('E2E project')
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByRole('link', { name: 'Your data', exact: true }).click()

  await expect(page.getByRole('heading', { name: 'Import from Jira' })).toBeVisible()
  await uploadCsv(page, 'issues.csv', ISSUES)
  await expect(page.getByRole('heading', { name: '2 issues ready to import from issues.csv' })).toBeVisible()
  const confirm = page.getByRole('button', { name: 'Import Jira issues' })
  await expect(confirm).toBeDisabled()
  const before = await storedRaw(page)
  await page.getByLabel('Destination project').selectOption({ label: 'E2E project' })
  await expect(page.getByText('2 to add and 0 to update.')).toBeVisible()
  await expect(page.getByText('Sprint assignments and acceptance criteria are kept.')).toHaveCount(0)
  expect(await storedRaw(page)).toBe(before)

  await confirm.click()
  const announcement = page.getByRole('status')
  await expect(announcement).toHaveText('Imported issues.csv into E2E project. Added 2 and updated 0.')
  await expect(page.getByLabel('Jira CSV file (.csv)')).toBeFocused()

  const saved = JSON.parse((await storedRaw(page)) ?? 'null')
  expect(saved.workItems.map((item: { jiraIssueKey: string }) => item.jiraIssueKey)).toEqual(['BIKE-1', 'BIKE-2'])
  expect(saved.workItems[0]).toMatchObject({
    title: 'Fix "front", brake',
    type: 'bug',
    priority: 'critical',
    status: 'in_progress',
    description: 'Jira issue BIKE-1\n\nPad is worn',
    sprintId: null,
    acceptanceCriteria: [],
    projectId: saved.projects[0].id,
  })
  expect(saved.workItems[1]).toMatchObject({
    title: 'Check tires',
    type: 'story',
    priority: 'medium',
    status: 'done',
    description: 'Jira issue BIKE-2',
    sprintId: null,
  })
  expect(saved.workItems[0].createdAt).toBe(saved.workItems[0].updatedAt)
  expect(saved.workItems[0].createdAt).toBe(saved.workItems[1].createdAt)
  expect(Math.abs(Date.parse(saved.workItems[0].createdAt) - Date.now())).toBeLessThan(60_000)

  await page.getByRole('link', { name: 'Projects', exact: true }).click()
  await page.getByRole('link', { name: 'E2E project' }).click()
  const inProgress = page.getByRole('region', { name: /^In Progress/ })
  const done = page.getByRole('region', { name: /^Done/ })
  const brake = inProgress.getByRole('listitem').filter({ hasText: 'Fix "front", brake' })
  await expect(brake.getByText('Bug', { exact: true })).toBeVisible()
  await expect(brake.getByText('Critical priority')).toBeVisible()
  await expect(brake.getByText('Jira issue: BIKE-1', { exact: true })).toBeVisible()
  await expect(done.getByRole('heading', { name: 'Check tires' })).toBeVisible()
  await expect(done.getByText('Jira issue: BIKE-2', { exact: true })).toBeVisible()
  await expect(done.getByText('Low priority')).toHaveCount(0)
  await expect(done.getByText('Medium priority')).toBeVisible()
  await brake.getByRole('link', { name: 'Fix "front", brake', exact: true }).click()
  await expect(page.locator('.issue-page-content > .item-description')).toContainText('Pad is worn')
  await expect(page.getByLabel('Sprint', { exact: true }).locator('option:checked')).toHaveText('No sprint')
  await page.getByRole('link', { name: 'Back to board' }).click()

  await page.reload()
  await expect(page.getByRole('region', { name: /^In Progress/ }).getByRole('heading', { name: 'Fix "front", brake' })).toBeVisible()
  await expect(page.getByRole('region', { name: /^In Progress/ }).getByText('Jira issue: BIKE-1', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: /^Done/ }).getByRole('heading', { name: 'Check tires' })).toBeVisible()
  await expect(page.getByRole('region', { name: /^Done/ }).getByText('Jira issue: BIKE-2', { exact: true })).toBeVisible()
})

test('@smoke reimport updates the matching item and keeps its sprint and acceptance criteria', async ({ page }) => {
  const legacy = workItem({
    id: 'w-legacy',
    title: 'Old brakes',
    description: 'Jira issue BIKE-53\n\nOld text',
    acceptanceCriteria: ['Stops safely'],
    sprintId: 's1',
    priority: 'low',
  })
  const untouched = workItem({
    id: 'w-other',
    projectId: 'p2',
    title: 'Untouched copy',
    description: 'Leave this alone',
    jiraIssueKey: 'BIKE-53',
  })
  await seed(page, appData({
    projects: [project('p1', 'Bike calculator'), project('p2', 'Keep me')],
    workItems: [legacy, untouched],
    sprints: [activeSprint],
  }))
  await page.goto('/data')

  await uploadCsv(page, 'issues.csv', 'Summary,Issue key,Description,Status\nFix brakes,bike-53,New text,Done\nCheck tires,BIKE-54,,')
  await expect(page.getByRole('heading', { name: '2 issues ready to import from issues.csv' })).toBeVisible()
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText('1 to add and 1 to update.')).toBeVisible()
  await expect(page.getByText('Matching issues overwrite the fields included in the CSV. Acceptance criteria are replaced when that column is present, and kept when it is absent. Sprint assignments are kept.')).toBeVisible()
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported issues.csv into Bike calculator. Added 1 and updated 1.')

  await page.goto('/projects/p1')
  const done = page.getByRole('region', { name: /^Done/ })
  const updated = done.getByRole('listitem').filter({ hasText: 'Fix brakes' })
  await expect(updated).toBeVisible()
  await expect(updated.getByRole('link', { name: 'Fix brakes', exact: true })).toBeVisible()
  await updated.getByRole('link', { name: 'Fix brakes', exact: true }).click()
  await expect(page.getByLabel('Sprint', { exact: true })).toHaveValue('s1')
  await expect(page.getByText('Stops safely')).toBeVisible()
  await expect(page.locator('.issue-page-content > .item-description')).toContainText('New text')
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(page.getByRole('heading', { name: 'Check tires' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Show all' }).click()
  const added = page.getByRole('region', { name: /^Backlog/ }).getByRole('listitem').filter({ hasText: 'Check tires' })
  await expect(added).toBeVisible()
  await added.getByRole('link', { name: 'Check tires', exact: true }).click()
  await expect(page.getByText('Jira issue BIKE-54')).toBeVisible()
  await expect(page.getByLabel('Sprint', { exact: true }).locator('option:checked')).toHaveText('No sprint')
  await page.getByRole('link', { name: 'Back to board' }).click()

  await page.goto('/projects/p2')
  await expect(page.getByRole('heading', { name: 'Untouched copy' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Fix brakes' })).toHaveCount(0)

  await page.goto('/data')
  await uploadCsv(page, 'issues.csv', 'Summary,Issue key\nRetest brakes,BIKE-53')
  await expect(page.getByRole('heading', { name: '1 issue ready to import from issues.csv' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Import Jira issues' })).toBeDisabled()
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText('0 to add and 1 to update.')).toBeVisible()
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported issues.csv into Bike calculator. Added 0 and updated 1.')

  await page.goto('/projects/p1')
  const kept = page.getByRole('region', { name: /^Done/ }).getByRole('listitem').filter({ hasText: 'Retest brakes' })
  await expect(kept).toBeVisible()
  await kept.getByRole('link', { name: 'Retest brakes', exact: true }).click()
  await expect(page.getByLabel('Sprint', { exact: true })).toHaveValue('s1')
  await expect(page.getByText('Stops safely')).toBeVisible()
  await expect(page.locator('.issue-page-content > .item-description')).toContainText('New text')
  await expect(page.getByText('Low', { exact: true })).toBeVisible()

  const saved = JSON.parse((await storedRaw(page)) ?? 'null')
  expect(saved.workItems).toHaveLength(3)
  expect(saved.workItems.find((item: { id: string }) => item.id === 'w-legacy')).toMatchObject({
    title: 'Retest brakes',
    jiraIssueKey: 'BIKE-53',
    description: 'Jira issue bike-53\n\nNew text',
    status: 'done',
    sprintId: 's1',
    acceptanceCriteria: ['Stops safely'],
    priority: 'low',
    type: 'story',
    projectId: 'p1',
  })
  expect(saved.workItems.find((item: { id: string }) => item.id === 'w-other')).toEqual(untouched)
})

test('@smoke reimport keeps status on a completed sprint and still moves an active sprint item', async ({ page }) => {
  const completedItem = workItem({
    id: 'w-done',
    title: 'Old brakes',
    description: 'Jira issue BIKE-53\n\nOld text',
    acceptanceCriteria: ['Stops safely'],
    sprintId: 's1',
    status: 'done',
    jiraIssueKey: 'BIKE-53',
  })
  const activeItem = workItem({
    id: 'w-active',
    title: 'Old tires',
    description: 'Jira issue BIKE-54',
    sprintId: 's2',
    status: 'ready',
    jiraIssueKey: 'BIKE-54',
  })
  await seed(page, appData({
    projects: [project('p1', 'Bike calculator')],
    workItems: [completedItem, activeItem],
    sprints: [
      { ...activeSprint, state: 'completed' },
      { ...activeSprint, id: 's2', name: 'Sprint 2', state: 'active' },
    ],
  }))
  await page.goto('/data')

  await uploadCsv(
    page,
    'issues.csv',
    'Summary,Issue key,Status\nFix brakes,BIKE-53,In Progress\nFix tires,BIKE-54,In Progress',
  )
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText('0 to add and 2 to update.')).toBeVisible()
  await expect(page.getByText(
    'Matching issues overwrite the fields included in the CSV. Acceptance criteria are replaced when that column is present, and kept when it is absent. Sprint assignments are kept. Items in completed sprints keep their current status.',
  )).toBeVisible()
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported issues.csv into Bike calculator. Added 0 and updated 2.')
  await expect(page.getByLabel('Jira CSV file (.csv)')).toBeFocused()

  await page.goto('/projects/p1?sprint=all')
  const done = page.getByRole('region', { name: /^Done/ })
  const inProgress = page.getByRole('region', { name: /^In Progress/ })
  const brakes = done.getByRole('listitem').filter({ hasText: 'Fix brakes' })
  const tires = inProgress.getByRole('listitem').filter({ hasText: 'Fix tires' })
  await expect(brakes).toBeVisible()
  await expect(inProgress.getByRole('heading', { name: 'Fix brakes' })).toHaveCount(0)
  await expect(brakes.locator('.card-status')).toHaveText('Jira status: In Progress')
  await brakes.getByRole('link', { name: 'Fix brakes', exact: true }).click()
  await expect(page.getByLabel('Sprint', { exact: true })).toHaveValue('s1')
  await expect(page.getByText('Stops safely')).toBeVisible()
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(page.getByLabel('Show', { exact: true })).toHaveValue('all')
  await expect(tires).toBeVisible()
  await expect(tires.locator('.card-status')).toHaveText('Jira status: In Progress')
  await tires.getByRole('link', { name: 'Fix tires', exact: true }).click()
  await expect(page.getByLabel('Sprint', { exact: true })).toHaveValue('s2')
  await page.getByRole('link', { name: 'Back to board' }).click()

  const saved = JSON.parse((await storedRaw(page)) ?? 'null')
  expect(saved.sprints.map((sprint: { id: string; state: string }) => [sprint.id, sprint.state])).toEqual([
    ['s1', 'completed'],
    ['s2', 'active'],
  ])
  expect(saved.workItems.find((item: { id: string }) => item.id === 'w-done')).toMatchObject({
    title: 'Fix brakes',
    status: 'done',
    sprintId: 's1',
    jiraIssueKey: 'BIKE-53',
    acceptanceCriteria: ['Stops safely'],
    description: 'Jira issue BIKE-53\n\nOld text',
  })
  expect(saved.workItems.find((item: { id: string }) => item.id === 'w-active')).toMatchObject({
    title: 'Fix tires',
    status: 'in_progress',
    sprintId: 's2',
    jiraIssueKey: 'BIKE-54',
  })
})

test('a destination with two matches for one Jira key cannot be imported', async ({ page }) => {
  const duplicates = appData({
    projects: [project('p1', 'Bike calculator')],
    workItems: [
      workItem({ id: 'w1', title: 'First copy', description: 'Jira issue BIKE-53' }),
      workItem({ id: 'w2', title: 'Second copy', description: 'Jira issue BIKE-53' }),
    ],
  })
  const raw = await seed(page, duplicates)
  await page.goto('/data')
  await uploadCsv(page, 'issues.csv', 'Summary,Issue key,Issue Type,Status\nFix brakes,BIKE-53,Bug,Done')
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText('This project has multiple work items for BIKE-53. Keep one work item per Jira key before importing.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Import Jira issues' })).toBeDisabled()
  expect(await storedRaw(page)).toBe(raw)
  await page.goto('/projects/p1')
  await expect(page.getByRole('heading', { name: 'First copy' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Second copy' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Fix brakes' })).toHaveCount(0)
})

test('an invalid Jira CSV shows an error and does not change stored data', async ({ page }) => {
  const raw = await seed(page, appData({ projects: [project('p1', 'Bike calculator')] }))
  await page.goto('/data')

  await uploadCsv(page, 'issues.csv', 'Title,Key\nFix brakes,BIKE-53')
  await expect(page.getByRole('alert')).toHaveText(
    'issues.csv couldn’t be imported. The CSV needs Jira’s Summary and Issue key columns. Export CSV (All fields) from Jira.',
  )
  await expect(page.getByRole('button', { name: 'Import Jira issues' })).toHaveCount(0)

  await uploadCsv(page, 'empty.csv', '')
  await expect(page.getByRole('alert')).toHaveText('empty.csv couldn’t be imported. The CSV contains no issues.')
  await expect(page.getByText('Summary and Issue key')).toHaveCount(0)

  await uploadCsv(page, 'dupes.csv', 'Summary,Issue key\nFirst,BIKE-1\nSecond,bike-1')
  await expect(page.getByRole('alert')).toHaveText('dupes.csv couldn’t be imported. Issue bike-1 appears more than once in the CSV.')
  await expect(page.getByRole('button', { name: 'Import Jira issues' })).toHaveCount(0)
  expect(await storedRaw(page)).toBe(raw)
})

test('cancel discards the Jira preview and leaves stored data unchanged', async ({ page }) => {
  const raw = await seed(page, appData({ projects: [project('p1', 'Bike calculator')] }))
  await page.goto('/data')
  const input = page.getByLabel('Jira CSV file (.csv)')
  await uploadCsv(page, 'issues.csv', ISSUES)
  await expect(page.getByRole('button', { name: 'Import Jira issues' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel Jira import' }).click()
  await expect(page.getByRole('heading', { name: /ready to import/ })).toHaveCount(0)
  await expect(input).toBeFocused()
  expect(await storedRaw(page)).toBe(raw)
  await uploadCsv(page, 'issues.csv', ISSUES)
  await expect(page.getByRole('heading', { name: '2 issues ready to import from issues.csv' })).toBeVisible()
  expect(await storedRaw(page)).toBe(raw)
})

test('with no projects, Jira import asks for a project before it accepts a file', async ({ page }) => {
  await page.goto('/data')
  await expect(page.getByRole('heading', { name: 'Import from Jira' })).toBeVisible()
  await expect(page.getByLabel('Jira CSV file (.csv)')).toHaveCount(0)
  await page.getByRole('link', { name: 'Create a project' }).click()
  await expect(page).toHaveTitle('Projects · SprintLab')
  await expect(page.getByText('No projects yet.')).toBeVisible()
})

test('a Jira CSV larger than 5 MB is refused before it is imported', async ({ page }) => {
  const raw = await seed(page, appData({ projects: [project('p1', 'Bike calculator')] }))
  await page.goto('/data')
  await uploadCsv(page, 'huge.csv', Buffer.alloc(5 * 1024 * 1024 + 1))
  await expect(page.getByRole('alert')).toHaveText('Choose a Jira CSV file no larger than 5 MB.')
  await expect(page.getByRole('button', { name: 'Import Jira issues' })).toHaveCount(0)
  expect(await storedRaw(page)).toBe(raw)
})

// The bike emoji sits on the 120-character cut, so a split surrogate must not be stored.
const emojiSummary = `${'x'.repeat(118)}🚲 details`
const emojiTitle = `${'x'.repeat(118)}…`
const exactTitle = 'y'.repeat(120)
const longAscii = 'z'.repeat(121)
const longAsciiTitle = `${'z'.repeat(119)}…`

test('@smoke a long Jira summary is shortened on the board and the full text stays in the description', async ({ page }) => {
  await seed(page, appData({ projects: [project('p1', 'Bike calculator')] }))
  await page.goto('/data')
  await uploadCsv(page, 'long.csv', [
    'Summary,Issue key,Description',
    `${emojiSummary},ABC-1,Original description`,
    `${exactTitle},ABC-2,`,
    `${longAscii},ABC-3,Notes`,
  ].join('\n'))

  await expect(page.getByRole('heading', { name: '3 issues ready to import from long.csv' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText('3 to add and 0 to update.')).toBeVisible()
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported long.csv into Bike calculator. Added 3 and updated 0.')

  const saved = JSON.parse((await storedRaw(page)) ?? 'null')
  const byKey = Object.fromEntries(saved.workItems.map((item: { jiraIssueKey: string }) => [item.jiraIssueKey, item]))
  expect(byKey['ABC-1']).toMatchObject({
    title: emojiTitle,
    description: `Jira issue ABC-1\n\n${emojiSummary}\n\nOriginal description`,
    status: 'backlog',
    sprintId: null,
  })
  expect(byKey['ABC-1'].title).not.toContain('🚲')
  expect(byKey['ABC-2']).toMatchObject({
    title: exactTitle,
    description: 'Jira issue ABC-2',
  })
  expect(byKey['ABC-3']).toMatchObject({
    title: longAsciiTitle,
    description: `Jira issue ABC-3\n\n${longAscii}\n\nNotes`,
  })
  expect(emojiTitle.length).toBeLessThanOrEqual(120)
  expect(longAsciiTitle).toHaveLength(120)
  expect(exactTitle).toHaveLength(120)

  await page.goto('/projects/p1')
  const backlog = page.getByRole('region', { name: /^Backlog/ })
  const emojiCard = backlog.getByRole('listitem').filter({ has: page.getByRole('heading', { name: emojiTitle, exact: true }) })
  const exactCard = backlog.getByRole('listitem').filter({ has: page.getByRole('heading', { name: exactTitle, exact: true }) })
  const asciiCard = backlog.getByRole('listitem').filter({ has: page.getByRole('heading', { name: longAsciiTitle, exact: true }) })
  await expect(emojiCard).toBeVisible()
  await expect(exactCard).toBeVisible()
  await expect(asciiCard).toBeVisible()
  await emojiCard.getByRole('link', { name: emojiTitle, exact: true }).click()
  await expect(page.locator('.issue-page-content > .item-description')).toContainText(emojiSummary)
  await expect(page.locator('.issue-page-content > .item-description')).toContainText('Original description')
  await page.getByRole('link', { name: 'Back to board' }).click()
  await asciiCard.getByRole('link', { name: longAsciiTitle, exact: true }).click()
  await expect(page.locator('.issue-page-content > .item-description')).toContainText(longAscii)
  await expect(page.locator('.issue-page-content > .item-description')).toContainText('Notes')
  await page.getByRole('link', { name: 'Back to board' }).click()
  await exactCard.getByRole('link', { name: exactTitle, exact: true }).click()
  await expect(page.getByText('Jira issue ABC-2', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: exactTitle, exact: true })).toHaveCount(1)
})

test('a summary-only reimport keeps descriptions and appends a long summary once', async ({ page }) => {
  const appended = `${'a'.repeat(118)}🚲 details`
  const appendedTitle = `${'a'.repeat(118)}…`
  const alreadySummary = `${'b'.repeat(121)}`
  const alreadyTitle = `${'b'.repeat(119)}…`
  const already = `Jira issue LONG-2\n\n${alreadySummary}`
  const addedSummary = `${'c'.repeat(121)}`
  const addedTitle = `${'c'.repeat(119)}…`
  const emptySummary = `${'d'.repeat(121)}`
  const emptyTitle = `${'d'.repeat(119)}…`

  await seed(page, appData({
    projects: [project('p1', 'Bike calculator')],
    sprints: [activeSprint],
    workItems: [
      workItem({
        id: 'w-notes',
        title: 'Old long',
        description: 'Keep my notes',
        acceptanceCriteria: ['Stops safely'],
        sprintId: 's1',
        priority: 'low',
        status: 'ready',
        jiraIssueKey: 'LONG-1',
      }),
      workItem({
        id: 'w-already',
        title: 'Old already',
        description: already,
        jiraIssueKey: 'LONG-2',
      }),
      workItem({
        id: 'w-exact',
        title: 'Old exact',
        description: 'Leave the short one',
        acceptanceCriteria: ['Still here'],
        jiraIssueKey: 'LONG-4',
      }),
      workItem({
        id: 'w-empty',
        title: 'Old empty',
        description: '',
        jiraIssueKey: 'LONG-5',
      }),
    ],
  }))
  await page.goto('/data')
  await uploadCsv(page, 'summary-only.csv', [
    'Summary,Issue key',
    `${appended},long-1`,
    `${alreadySummary},LONG-2`,
    `${addedSummary},long-3`,
    `${exactTitle},LONG-4`,
    `${emptySummary},LONG-5`,
  ].join('\n'))
  await expect(page.getByRole('heading', { name: '5 issues ready to import from summary-only.csv' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText('1 to add and 4 to update.')).toBeVisible()
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported summary-only.csv into Bike calculator. Added 1 and updated 4.')

  const saved = JSON.parse((await storedRaw(page)) ?? 'null')
  const byKey = (key: string) => saved.workItems.find((item: { jiraIssueKey: string }) => item.jiraIssueKey === key)
  expect(byKey('LONG-1')).toMatchObject({
    title: appendedTitle,
    description: `Keep my notes\n\n${appended}`,
    acceptanceCriteria: ['Stops safely'],
    sprintId: 's1',
    priority: 'low',
    type: 'story',
    status: 'ready',
  })
  expect(byKey('LONG-2')).toMatchObject({ title: alreadyTitle, description: already })
  expect(byKey('LONG-2').description.split(alreadySummary)).toHaveLength(2)
  expect(byKey('LONG-3')).toMatchObject({
    title: addedTitle,
    description: `Jira issue LONG-3\n\n${addedSummary}`,
    status: 'backlog',
    sprintId: null,
  })
  expect(byKey('LONG-4')).toMatchObject({
    title: exactTitle,
    description: 'Leave the short one',
    acceptanceCriteria: ['Still here'],
  })
  expect(byKey('LONG-5')).toMatchObject({
    title: emptyTitle,
    description: emptySummary,
  })

  await uploadCsv(page, 'with-description.csv', [
    'Summary,Issue key,Description',
    `${appended},long-1,Fresh notes`,
  ].join('\n'))
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText('0 to add and 1 to update.')).toBeVisible()
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported with-description.csv into Bike calculator. Added 0 and updated 1.')

  const after = JSON.parse((await storedRaw(page)) ?? 'null')
  expect(after.workItems.find((item: { id: string }) => item.id === 'w-notes')).toMatchObject({
    title: appendedTitle,
    description: `Jira issue long-1\n\n${appended}\n\nFresh notes`,
    acceptanceCriteria: ['Stops safely'],
    sprintId: 's1',
    priority: 'low',
    status: 'ready',
  })
  expect(after.workItems.find((item: { id: string }) => item.id === 'w-already').description).toBe(already)

  await page.goto('/projects/p1?sprint=all')
  const notes = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: appendedTitle, exact: true }) })
  const kept = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: exactTitle, exact: true }) })
  const added = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: addedTitle, exact: true }) })
  await expect(notes.getByText('Sprint: Sprint 1')).toBeVisible()
  await notes.getByRole('link', { name: appendedTitle, exact: true }).click()
  await expect(page.locator('.issue-page-content > .item-description')).toContainText('Fresh notes')
  await expect(page.locator('.issue-page-content > .item-description')).toContainText(appended)
  await expect(page.getByText('Keep my notes')).toHaveCount(0)
  await expect(page.getByText('Stops safely')).toBeVisible()
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(page.getByLabel('Show', { exact: true })).toHaveValue('all')
  await kept.getByRole('link', { name: exactTitle, exact: true }).click()
  await expect(page.getByText('Leave the short one')).toBeVisible()
  await page.getByRole('link', { name: 'Back to board' }).click()
  await added.getByRole('link', { name: addedTitle, exact: true }).click()
  await expect(page.locator('.issue-page-content > .item-description')).toContainText('Jira issue LONG-3')
  await expect(page.locator('.issue-page-content > .item-description')).toContainText(addedSummary)
})

test('@smoke Jira import confirmation sits in the import section and the live regions stay mounted', async ({ page }) => {
  await seed(page, appData({ projects: [project('p1', 'Bike calculator')] }))
  await page.goto('/data')

  const jira = page.getByRole('region', { name: 'Import from Jira' })
  const file = jira.getByLabel('Jira CSV file (.csv)')
  const confirmation = jira.locator('p[aria-live="polite"][aria-atomic="true"]')
  const pageLive = page.locator('[aria-labelledby="data-heading"] > p[aria-live="polite"]')

  await expect(confirmation).toBeAttached()
  await expect(confirmation).toHaveAttribute('aria-live', 'polite')
  await expect(confirmation).toHaveAttribute('aria-atomic', 'true')
  await expect(confirmation).toHaveClass(/visually-hidden/)
  await expect(confirmation).toHaveText('')
  await expect(confirmation).not.toHaveAttribute('role')
  await expect(pageLive).toBeAttached()
  await expect(pageLive).toHaveAttribute('aria-live', 'polite')
  await expect(pageLive).toHaveAttribute('aria-atomic', 'true')
  await expect(pageLive).toHaveAttribute('role', 'status')
  await expect(pageLive).toHaveClass(/visually-hidden/)
  await expect(pageLive).toHaveText('')

  await uploadCsv(page, 'issues.csv', 'Summary,Issue key\nFix brakes,BIKE-53')
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await page.getByRole('button', { name: 'Import Jira issues' }).click()

  await expect(confirmation).toBeVisible()
  await expect(confirmation).toHaveClass(/announcement/)
  await expect(confirmation).toHaveAttribute('role', 'status')
  await expect(confirmation).toHaveText('Imported issues.csv into Bike calculator. Added 1 and updated 0.')
  await expect(confirmation).toBeInViewport({ ratio: 1 })
  await expect(file).toBeFocused()
  await expect(jira.getByRole('status')).toHaveCount(1)
  await expect(pageLive).toHaveText('')
  await expect(pageLive).not.toHaveAttribute('role')
  await expect(pageLive).toHaveClass(/visually-hidden/)
  const fileBox = await file.boundingBox()
  const confirmBox = await confirmation.boundingBox()
  expect(fileBox).not.toBeNull()
  expect(confirmBox).not.toBeNull()
  expect(confirmBox!.y).toBeGreaterThan(fileBox!.y)
  expect(confirmBox!.y - fileBox!.y).toBeLessThan(160)

  await uploadCsv(page, 'more.csv', 'Summary,Issue key\nCheck tires,BIKE-54')
  await expect(jira.getByRole('heading', { name: '1 issue ready to import from more.csv' })).toBeVisible()
  await expect(jira.getByRole('status')).toHaveCount(0)
  await expect(confirmation).toBeAttached()
  await expect(confirmation).toHaveAttribute('aria-live', 'polite')
  await expect(confirmation).toHaveText('')
  await expect(confirmation).not.toHaveAttribute('role')
  await expect(confirmation).toHaveClass(/visually-hidden/)
  await expect(pageLive).toHaveAttribute('role', 'status')
  await expect(pageLive).toHaveText('')

  await page.getByRole('button', { name: 'Add demo project' }).click()
  await expect(pageLive).toHaveText('Added the demo project “SprintLab (demo)”.')
  await expect(pageLive).toHaveClass(/announcement/)
  await expect(pageLive).toHaveAttribute('role', 'status')
  await expect(pageLive).toBeFocused()
  await expect(confirmation).toHaveText('')
  await expect(confirmation).not.toHaveAttribute('role')

  await uploadCsv(page, 'next.csv', 'Summary,Issue key\nPump tires,BIKE-55')
  await expect(jira.getByRole('heading', { name: '1 issue ready to import from next.csv' })).toBeVisible()
  await expect(pageLive).toHaveText('Added the demo project “SprintLab (demo)”.')
  await expect(pageLive).toHaveAttribute('role', 'status')
  await expect(jira.getByRole('status')).toHaveCount(0)
  await expect(confirmation).toBeAttached()
  await expect(confirmation).toHaveText('')
})

test('@smoke a Jira acceptance-criteria column is saved, shown on the board, and replaced only when that column is present', async ({ page }) => {
  const existing = workItem({
    id: 'w-legacy',
    title: 'Old brakes',
    description: 'Keep my notes',
    acceptanceCriteria: ['Hand written'],
    jiraIssueKey: 'BIKE-53',
  })
  await seed(page, appData({
    projects: [project('p1', 'Bike calculator')],
    workItems: [existing],
  }))
  await page.goto('/data')
  await expect(page.locator('#jira-import-help')).toHaveText(
    "Add or update Jira issues in a SprintLab project. In Jira, export CSV (All fields) using commas. Comments are saved on the work item, separate from its description. An Acceptance Criteria column is saved as the work item's acceptance criteria.",
  )

  const criteriaCsv = [
    'Summary,Issue key,Description,Custom field (Acceptance Criteria) [customfield_10034],Acceptance Criteria',
    'Fix brakes,BIKE-1,Pad worn,"* Stops safely',
    '  in traffic',
    '- [x] Keeps the notes',
    '- [ ]',
    '* ',
    '#",From the other column',
    'Check tires,BIKE-2,Notes,,',
    'Plain line,BIKE-3,,"Given a rider, they can save",',
    'Split lines,BIKE-4,,"* Stops safely',
    'Keeps the notes',
    '',
    '  Still separate",',
    'Checkbox text,BIKE-5,,* [x]=0 is accepted,',
    'Markers only,BIKE-6,,"*',
    '#",',
    'Before marker,BIKE-7,,"First criterion',
    '  Second criterion',
    '* Third criterion",',
    'Replace mine,BIKE-53,New text,* Fresh criterion,',
  ].join('\n')

  await uploadCsv(page, 'issues.csv', criteriaCsv)
  await expect(page.getByRole('heading', { name: '8 issues ready to import from issues.csv' })).toBeVisible()
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText('7 to add and 1 to update.')).toBeVisible()
  await expect(page.getByText('Acceptance criteria are replaced when that column is present, and kept when it is absent.')).toBeVisible()
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported issues.csv into Bike calculator. Added 7 and updated 1.')

  const saved = JSON.parse((await storedRaw(page)) ?? 'null')
  const byKey = (key: string) => saved.workItems.find((item: { jiraIssueKey: string }) => item.jiraIssueKey === key)
  expect(byKey('BIKE-1')).toMatchObject({
    description: 'Jira issue BIKE-1\n\nPad worn',
    acceptanceCriteria: ['Stops safely in traffic', 'Keeps the notes', 'From the other column'],
    status: 'backlog',
    sprintId: null,
  })
  expect(byKey('BIKE-1').description).not.toContain('Stops safely')
  expect(byKey('BIKE-1').description).not.toContain('From the other column')
  expect(byKey('BIKE-2')).toMatchObject({
    description: 'Jira issue BIKE-2\n\nNotes',
    acceptanceCriteria: [],
  })
  expect(byKey('BIKE-3').acceptanceCriteria).toEqual(['Given a rider, they can save'])
  expect(byKey('BIKE-4').acceptanceCriteria).toEqual(['Stops safely', 'Keeps the notes', 'Still separate'])
  expect(byKey('BIKE-5').acceptanceCriteria).toEqual(['[x]=0 is accepted'])
  expect(byKey('BIKE-6').acceptanceCriteria).toEqual([])
  expect(byKey('BIKE-7').acceptanceCriteria).toEqual(['First criterion', 'Second criterion', 'Third criterion'])
  expect(byKey('BIKE-53')).toMatchObject({
    id: 'w-legacy',
    title: 'Replace mine',
    description: 'Jira issue BIKE-53\n\nNew text',
    acceptanceCriteria: ['Fresh criterion'],
    priority: 'medium',
    type: 'story',
    sprintId: null,
  })
  expect(byKey('BIKE-53').description).not.toContain('Fresh criterion')
  expect(byKey('BIKE-53').description).not.toContain('Hand written')

  await page.goto('/projects/p1')
  const card = (title: string) => page.getByRole('region', { name: /^Backlog/ }).getByRole('listitem').filter({
    has: page.getByRole('heading', { name: title, exact: true }),
  })
  const issue = page.locator('.issue-page')
  const brakes = card('Fix brakes')
  await expect(brakes.getByText('3 acceptance criteria', { exact: true })).toBeVisible()
  await brakes.getByRole('link', { name: 'Fix brakes', exact: true }).click()
  const criteriaHeading = issue.getByRole('heading', { name: 'Acceptance criteria', level: 3 })
  await expect(criteriaHeading).toBeVisible()
  await expect(issue.locator('.item-criteria li')).toHaveText([
    'Stops safely in traffic',
    'Keeps the notes',
    'From the other column',
  ])
  await expect(issue.locator('.issue-page-content > .item-description')).toHaveText('Jira issue BIKE-1\n\nPad worn')
  await expect(issue.locator('.item-criteria')).not.toContainText('- [x]')
  await expect(issue.locator('.item-criteria')).not.toContainText('* Stops safely')

  await page.getByRole('link', { name: 'Back to board' }).click()
  const tires = card('Check tires')
  await expect(tires.getByText(/\d+ acceptance criteria/)).toHaveCount(0)
  await tires.getByRole('link', { name: 'Check tires', exact: true }).click()
  await expect(issue.getByRole('heading', { name: 'Acceptance criteria', level: 3 })).toBeVisible()
  await expect(issue.getByText('No acceptance criteria yet.', { exact: true })).toBeVisible()
  await expect(issue.locator('.issue-page-content > .item-description')).toHaveText('Jira issue BIKE-2\n\nNotes')

  await page.getByRole('link', { name: 'Back to board' }).click()
  const checkbox = card('Checkbox text')
  await expect(checkbox.getByText('1 acceptance criterion', { exact: true })).toBeVisible()
  await checkbox.getByRole('link', { name: 'Checkbox text', exact: true }).click()
  await expect(issue.locator('.item-criteria li')).toHaveText(['[x]=0 is accepted'])

  await page.getByRole('link', { name: 'Back to board' }).click()
  await card('Markers only').getByRole('link', { name: 'Markers only', exact: true }).click()
  await expect(issue.getByText('No acceptance criteria yet.', { exact: true })).toBeVisible()
  await expect(issue.locator('.item-criteria li')).toHaveCount(0)

  await page.getByRole('link', { name: 'Back to board' }).click()
  await card('Before marker').getByRole('link', { name: 'Before marker', exact: true }).click()
  await expect(issue.locator('.item-criteria li')).toHaveText([
    'First criterion',
    'Second criterion',
    'Third criterion',
  ])

  await page.getByRole('link', { name: 'Back to board' }).click()
  const replaced = card('Replace mine')
  await expect(replaced.getByText('1 acceptance criterion', { exact: true })).toBeVisible()
  await replaced.getByRole('link', { name: 'Replace mine', exact: true }).click()
  await expect(issue.locator('.item-criteria li')).toHaveText(['Fresh criterion'])
  await expect(issue.getByText('Hand written')).toHaveCount(0)
  await expect(issue.locator('.issue-page-content > .item-description')).toHaveText('Jira issue BIKE-53\n\nNew text')

  await page.getByRole('link', { name: 'Back to board' }).click()
  await page.reload()
  await card('Fix brakes').getByRole('link', { name: 'Fix brakes', exact: true }).click()
  await expect(page.getByText('Stops safely in traffic', { exact: true })).toBeVisible()

  await page.goto('/data')
  await uploadCsv(page, 'title-only.csv', 'Summary,Issue key\nReplace mine,BIKE-53')
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText('0 to add and 1 to update.')).toBeVisible()
  await expect(page.getByText('Acceptance criteria are replaced when that column is present, and kept when it is absent.')).toBeVisible()
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported title-only.csv into Bike calculator. Added 0 and updated 1.')

  const kept = JSON.parse((await storedRaw(page)) ?? 'null')
  const keptItem = kept.workItems.find((item: { id: string }) => item.id === 'w-legacy')
  expect(keptItem).toMatchObject({
    title: 'Replace mine',
    description: 'Jira issue BIKE-53\n\nNew text',
    acceptanceCriteria: ['Fresh criterion'],
  })
  expect(kept.workItems.find((item: { jiraIssueKey: string }) => item.jiraIssueKey === 'BIKE-1').acceptanceCriteria).toEqual([
    'Stops safely in traffic',
    'Keeps the notes',
    'From the other column',
  ])

  await uploadCsv(page, 'cleared.csv', 'Summary,Issue key,Acceptance Criteria\nReplace mine,BIKE-53,')
  await expect(page.getByText('0 to add and 1 to update.')).toBeVisible()
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported cleared.csv into Bike calculator. Added 0 and updated 1.')

  const cleared = JSON.parse((await storedRaw(page)) ?? 'null')
  expect(cleared.workItems.find((item: { id: string }) => item.id === 'w-legacy')).toMatchObject({
    description: 'Jira issue BIKE-53\n\nNew text',
    acceptanceCriteria: [],
  })
  expect(cleared.workItems.find((item: { jiraIssueKey: string }) => item.jiraIssueKey === 'BIKE-1').acceptanceCriteria).toEqual([
    'Stops safely in traffic',
    'Keeps the notes',
    'From the other column',
  ])

  await page.goto('/projects/p1')
  const clearedCard = card('Replace mine')
  await expect(clearedCard.getByText('1 acceptance criterion')).toHaveCount(0)
  await clearedCard.getByRole('link', { name: 'Replace mine', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Acceptance criteria', level: 3 })).toBeVisible()
  await expect(page.getByText('No acceptance criteria yet.', { exact: true })).toBeVisible()
  await expect(page.locator('.item-criteria')).toHaveCount(0)
  await page.getByRole('link', { name: 'Back to board' }).click()
  await card('Fix brakes').getByRole('link', { name: 'Fix brakes', exact: true }).click()
  await expect(page.getByText('Stops safely in traffic', { exact: true })).toBeVisible()
})

test('@smoke delete all and reimport removes the project’s items and adds the file as new', async ({ page }) => {
  const before = {
    ...appData({
      projects: [project('p1', 'Bike calculator'), project('p2', 'Keep me')],
      workItems: [
        workItem({ id: 'w1', title: 'One', sprintId: 's1', assigneeId: 'a1', jiraIssueKey: 'BIKE-53', acceptanceCriteria: ['Stops safely'] }),
        workItem({ id: 'w2', title: 'Two' }),
        workItem({ id: 'w3', projectId: 'p2', title: 'Other' }),
      ],
      sprints: [activeSprint],
    }),
    assignees: [{ id: 'a1', name: 'Jordan' }],
  }
  await seed(page, before)
  await page.goto('/data')

  await uploadCsv(page, 'issues.csv', 'Summary,Issue key,Status\nNew brakes,BIKE-53,Done')
  const replace = page.getByRole('button', { name: 'Delete all and reimport' })
  await expect(replace).toBeDisabled()
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(replace).toBeEnabled()
  await expect(page.getByText(
    'Delete all and reimport removes every work item in Bike calculator, then adds the issues in this file. Sprint assignments on those items are not kept.',
  )).toBeVisible()

  await replace.click()
  const dialog = page.getByRole('dialog', { name: 'Delete all work items in Bike calculator?' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused()
  await expect(dialog).toContainText('This removes 2 work items in Bike calculator, then adds 1 issue from issues.csv.')
  await expect(dialog).toContainText('Sprint assignments and other SprintLab edits on the removed items are lost.')
  await expect(dialog).toContainText('Sprints and other projects stay. This can’t be undone.')

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(JSON.parse((await storedRaw(page)) ?? 'null').workItems.map((item: { id: string }) => item.id)).toEqual(['w1', 'w2', 'w3'])

  await replace.click()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(JSON.parse((await storedRaw(page)) ?? 'null').workItems.map((item: { id: string }) => item.id)).toEqual(['w1', 'w2', 'w3'])
  await expect(page.getByRole('heading', { name: '1 issue ready to import from issues.csv' })).toBeVisible()

  await replace.click()
  await dialog.getByRole('button', { name: 'Delete all work items and import' }).click()
  await expect(page.getByRole('status')).toHaveText('Deleted 2 work items in Bike calculator and imported issues.csv. Added 1.')
  await expect(page.getByLabel('Jira CSV file (.csv)')).toBeFocused()

  const saved = JSON.parse((await storedRaw(page)) ?? 'null')
  expect(saved.sprints).toEqual(before.sprints)
  expect(saved.assignees).toEqual([{ id: 'a1', name: 'Jordan' }])
  expect(saved.projects.map((item: { id: string }) => item.id)).toEqual(['p1', 'p2'])
  expect(saved.workItems.map((item: { projectId: string }) => item.projectId)).toEqual(['p2', 'p1'])
  expect(saved.workItems.find((item: { projectId: string }) => item.projectId === 'p2').id).toBe('w3')
  const added = saved.workItems.find((item: { projectId: string }) => item.projectId === 'p1')
  expect(added.id).not.toBe('w1')
  expect(added).toMatchObject({
    title: 'New brakes',
    jiraIssueKey: 'BIKE-53',
    sprintId: null,
    status: 'done',
    acceptanceCriteria: [],
  })
  expect(added.assigneeId).toBeUndefined()

  await page.goto('/projects/p1?sprint=all')
  await expect(page.getByRole('heading', { name: 'New brakes', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'One', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Two', exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: 'New brakes', exact: true }).click()
  await expect(page.getByLabel('Sprint', { exact: true }).locator('option:checked')).toHaveText('No sprint')
  await page.goto('/projects/p2')
  await expect(page.getByRole('heading', { name: 'Other', exact: true })).toBeVisible()
  await page.goto('/projects/p1/sprints')
  await expect(page.getByRole('region', { name: 'Sprints', exact: true })).toContainText('Sprint 1')
  await page.goto('/data')
  await expect(page.getByRole('region', { name: 'SprintLab assignees' }).getByRole('listitem')).toHaveText('Jordan')
})

test('delete all and reimport deletes the project named in the confirmation', async ({ page }) => {
  await seed(page, {
    ...appData({
      projects: [project('p1', 'Bike calculator'), project('p2', 'Keep me')],
      workItems: [
        workItem({ id: 'w1', title: 'One', sprintId: 's1', jiraIssueKey: 'BIKE-53' }),
        workItem({ id: 'w2', title: 'Two' }),
        workItem({ id: 'w3', projectId: 'p2', title: 'Other' }),
      ],
      sprints: [activeSprint],
    }),
    assignees: [{ id: 'a1', name: 'Jordan' }],
  })
  await page.goto('/data')
  await uploadCsv(page, 'issues.csv', 'Summary,Issue key,Status\nNew brakes,BIKE-53,Done')
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await page.getByRole('button', { name: 'Delete all and reimport' }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete all work items in Bike calculator?' })
  await expect(dialog).toBeVisible()

  await page.getByLabel('Destination project').selectOption({ label: 'Keep me' }, { force: true })
  await expect(page.getByLabel('Destination project')).toHaveValue('p2')
  await expect(page.getByText(
    'Delete all and reimport removes every work item in Keep me, then adds the issues in this file. Sprint assignments on those items are not kept.',
  )).toBeVisible()
  await expect(dialog).toContainText('This removes 2 work items in Bike calculator, then adds 1 issue from issues.csv.')
  await expect(dialog).not.toContainText('Keep me')

  await dialog.getByRole('button', { name: 'Delete all work items and import' }).click()
  await expect(page.getByRole('status')).toHaveText('Deleted 2 work items in Bike calculator and imported issues.csv. Added 1.')
  const saved = JSON.parse((await storedRaw(page)) ?? 'null')
  expect(saved.workItems.find((item: { projectId: string }) => item.projectId === 'p2').id).toBe('w3')
  expect(saved.workItems.filter((item: { projectId: string }) => item.projectId === 'p1')).toHaveLength(1)
  expect(saved.workItems.find((item: { projectId: string }) => item.projectId === 'p1')).toMatchObject({
    title: 'New brakes',
    sprintId: null,
  })
  expect(saved.assignees).toEqual([{ id: 'a1', name: 'Jordan' }])
  expect(saved.sprints).toEqual([activeSprint])
})

test('delete all and reimport names a status the merge preview skips', async ({ page }) => {
  await seed(page, appData({
    projects: [project('p1', 'Bike calculator')],
    workItems: [
      workItem({ id: 'w1', title: 'One', sprintId: 's1', status: 'done', jiraIssueKey: 'BIKE-53' }),
      workItem({ id: 'w2', title: 'Two' }),
    ],
    sprints: [{ ...activeSprint, state: 'completed' }],
  }))
  await page.goto('/data')
  await uploadCsv(page, 'issues.csv', 'Summary,Issue key,Status\nNew brakes,BIKE-53,Waiting on vendor')
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText(/This import will add/)).toHaveCount(0)

  await page.getByRole('button', { name: 'Delete all and reimport' }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete all work items in Bike calculator?' })
  await expect(dialog).toContainText('This adds Waiting on vendor to Bike calculator.')
  await dialog.getByRole('button', { name: 'Delete all work items and import' }).click()
  await expect(page.getByRole('status')).toHaveText('Deleted 2 work items in Bike calculator and imported issues.csv. Added 1.')

  await page.goto('/projects/p1?sprint=all')
  const column = page.getByRole('region', { name: /^Waiting on vendor/ })
  await expect(column.getByRole('heading', { name: 'New brakes', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'One', exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Two', exact: true })).toHaveCount(0)
})

test('delete all and reimport still replaces a project with two matches for one key', async ({ page }) => {
  const raw = await seed(page, appData({
    projects: [project('p1', 'Bike calculator'), project('p2', 'Keep me')],
    workItems: [
      workItem({ id: 'w1', title: 'First copy', description: 'Jira issue BIKE-53' }),
      workItem({ id: 'w2', title: 'Second copy', description: 'Jira issue BIKE-53' }),
      workItem({ id: 'w3', projectId: 'p2', title: 'Other' }),
    ],
  }))
  await page.goto('/data')
  await uploadCsv(page, 'issues.csv', 'Summary,Issue key,Status\nNew brakes,BIKE-53,Done')
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText('This project has multiple work items for BIKE-53. Keep one work item per Jira key before importing.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Import Jira issues' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Delete all and reimport' })).toBeEnabled()
  expect(await storedRaw(page)).toBe(raw)

  await page.getByRole('button', { name: 'Delete all and reimport' }).click()
  const dialog = page.getByRole('dialog', { name: 'Delete all work items in Bike calculator?' })
  await expect(dialog).toContainText('This removes 2 work items in Bike calculator, then adds 1 issue from issues.csv.')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  expect(await storedRaw(page)).toBe(raw)

  await page.getByRole('button', { name: 'Delete all and reimport' }).click()
  await dialog.getByRole('button', { name: 'Delete all work items and import' }).click()
  await expect(page.getByRole('status')).toHaveText('Deleted 2 work items in Bike calculator and imported issues.csv. Added 1.')
  const saved = JSON.parse((await storedRaw(page)) ?? 'null')
  expect(saved.workItems.find((item: { projectId: string }) => item.projectId === 'p2').id).toBe('w3')
  expect(saved.workItems.filter((item: { projectId: string }) => item.projectId === 'p1')).toHaveLength(1)
  expect(saved.workItems.find((item: { projectId: string }) => item.projectId === 'p1')).toMatchObject({
    title: 'New brakes',
    jiraIssueKey: 'BIKE-53',
    status: 'done',
    sprintId: null,
  })
})
