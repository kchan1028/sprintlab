import { expect, test, type Page } from '@playwright/test'

// @covers src/features/data/**
// @covers src/features/workItems/Board.tsx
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
  await brake.getByText('Details and sprint').click()
  await expect(brake.getByText('Pad is worn')).toBeVisible()
  await expect(brake.getByText('No sprint assigned')).toBeVisible()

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
  await expect(updated.getByRole('button', { name: 'Fix brakes', exact: true })).toBeVisible()
  await expect(updated.getByLabel('Sprint for Fix brakes')).toHaveValue('s1')
  await expect(page.getByRole('heading', { name: 'Check tires' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Show all' }).click()
  const added = page.getByRole('region', { name: /^Backlog/ }).getByRole('listitem').filter({ hasText: 'Check tires' })
  await expect(added).toBeVisible()
  await updated.getByText('Details and sprint').click()
  await expect(updated.getByText('Stops safely')).toBeVisible()
  await expect(updated.getByText('New text')).toBeVisible()
  await added.getByText('Details and sprint').click()
  await expect(added.getByText('Jira issue BIKE-54')).toBeVisible()
  await expect(added.getByText('No sprint assigned')).toBeVisible()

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
  await expect(kept.getByLabel('Sprint for Retest brakes')).toHaveValue('s1')
  await kept.getByRole('button', { name: 'Retest brakes', exact: true }).click()
  await expect(kept.getByText('Stops safely')).toBeVisible()
  await expect(kept.getByText('New text')).toBeVisible()
  await expect(kept.getByText('Low priority')).toBeVisible()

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
  await expect(brakes.getByLabel('Status of Fix brakes')).toHaveValue('done')
  await expect(brakes.getByLabel('Sprint for Fix brakes')).toHaveValue('s1')
  await brakes.getByText('Details and sprint').click()
  await expect(brakes.getByText('Stops safely')).toBeVisible()
  await expect(tires).toBeVisible()
  await expect(tires.getByLabel('Status of Fix tires')).toHaveValue('in_progress')
  await expect(tires.getByLabel('Sprint for Fix tires')).toHaveValue('s2')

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
  await emojiCard.getByText('Details and sprint').click()
  await expect(emojiCard.getByText(emojiSummary)).toBeVisible()
  await expect(emojiCard.getByText('Original description')).toBeVisible()
  await asciiCard.getByText('Details and sprint').click()
  await expect(asciiCard.getByText(longAscii)).toBeVisible()
  await expect(asciiCard.getByText('Notes')).toBeVisible()
  await exactCard.getByText('Details and sprint').click()
  await expect(exactCard.getByText('Jira issue ABC-2', { exact: true })).toBeVisible()
  await expect(exactCard.getByText(exactTitle, { exact: true })).toHaveCount(1)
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
  await notes.getByText('Details and sprint').click()
  await expect(notes.getByText('Fresh notes')).toBeVisible()
  await expect(notes.getByText(appended)).toBeVisible()
  await expect(notes.getByText('Keep my notes')).toHaveCount(0)
  await expect(notes.getByText('Stops safely')).toBeVisible()
  await kept.getByText('Details and sprint').click()
  await expect(kept.getByText('Leave the short one')).toBeVisible()
  await added.getByText('Details and sprint').click()
  await expect(added.getByText('Jira issue LONG-3')).toBeVisible()
  await expect(added.getByText(addedSummary)).toBeVisible()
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
