import { expect, test, type Page } from '@playwright/test'

// @covers src/domain/jiraCsv.ts
// @covers src/domain/jiraImportPlan.ts
// @covers src/domain/types.ts
// @covers src/features/data/JiraImportSection.tsx
// @covers src/features/workItems/WorkItemPage.tsx
// @covers src/repository/validate.ts
// @covers src/index.css

const NOW = '2026-11-01T00:00:00.000Z'
const TITLE = 'Import all fields'
const RISK = 'Requires review\nBefore rollout'

const FIRST_CSV = [
  'Summary,Issue key,Labels,Labels,Custom field (Risk),  RISK  ,Reporter,',
  `${TITLE},BIKE-88,frontend,urgent,"${RISK}",Watch the rollout,Avery,`,
].join('\n')

const SECOND_CSV = [
  'summary,Issue Key, labels ,risk,Reporter',
  `${TITLE},BIKE-88,backend,Cleared,`,
].join('\n')

const IMPORTED_FIELDS = [
  { name: 'Summary', value: TITLE },
  { name: 'Issue key', value: 'BIKE-88' },
  { name: 'Labels', value: 'frontend' },
  { name: 'Labels', value: 'urgent' },
  { name: 'Custom field (Risk)', value: RISK },
  { name: '  RISK  ', value: 'Watch the rollout' },
  { name: 'Reporter', value: 'Avery' },
  { name: '', value: '' },
]

const MERGED_FIELDS = [
  { name: 'summary', value: TITLE },
  { name: 'Issue Key', value: 'BIKE-88' },
  { name: ' labels ', value: 'backend' },
  { name: 'risk', value: 'Cleared' },
  { name: 'Reporter', value: '' },
  { name: 'Custom field (Risk)', value: RISK },
  { name: '', value: '' },
]

type StoredItem = {
  id: string
  projectId: string
  jiraIssueKey?: string
  jiraFields?: { name: string; value: string }[]
  title: string
}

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

function appData(overrides: { projects?: unknown[]; workItems?: unknown[] } = {}) {
  return {
    schemaVersion: 1,
    projects: overrides.projects ?? [],
    workItems: overrides.workItems ?? [],
    sprints: [],
  }
}

async function seed(page: Page, data: unknown) {
  await page.addInitScript((stored) => {
    if (!sessionStorage.getItem('jira-fields-seeded')) {
      localStorage.setItem('sprintlab:data', stored)
      sessionStorage.setItem('jira-fields-seeded', '1')
    }
  }, JSON.stringify(data))
}

async function storedItems(page: Page): Promise<StoredItem[]> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('sprintlab:data')
    if (!raw) return []
    return (JSON.parse(raw) as { workItems: StoredItem[] }).workItems
  })
}

async function uploadCsv(page: Page, name: string, contents: string) {
  await page.getByLabel('Jira CSV file (.csv)').setInputFiles({
    name,
    mimeType: 'text/csv',
    buffer: Buffer.from(contents, 'utf8'),
  })
}

async function importCsv(page: Page, name: string, contents: string, summary: string) {
  await uploadCsv(page, name, contents)
  await expect(page.getByRole('heading', { name: `1 issue ready to import from ${name}` })).toBeVisible()
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText(summary)
}

function itemIn(items: StoredItem[], projectId: string, key: string) {
  const matches = items.filter((item) => item.projectId === projectId && item.jiraIssueKey === key)
  expect(matches).toHaveLength(1)
  return matches[0]
}

async function openImportedIssue(page: Page) {
  await page.goto('/projects/p1')
  const card = page.getByRole('region', { name: /^Backlog/ }).getByRole('listitem').filter({ hasText: TITLE })
  await card.getByRole('link', { name: `View issue ${TITLE}` }).click()
  await expect(page).toHaveURL(/\/projects\/p1\/issues\/[^/]+$/)
  await expect(page.getByRole('heading', { name: TITLE, exact: true })).toBeVisible()
}

async function expectFieldList(page: Page, fields: { name: string; value: string }[]) {
  const block = page.locator('.issue-page-jira-fields')
  await expect(block).toBeVisible()
  await expect(block).toHaveCSS('overflow-wrap', 'anywhere')
  await expect(block).toHaveCSS('border-top-style', 'solid')
  await expect(block.locator('dd').first()).toBeHidden()
  expect(await block.locator('dt').allTextContents()).toEqual(fields.map(({ name }) => name || 'Unnamed column'))
  expect(await block.locator('dd').allTextContents()).toEqual(fields.map(({ value }) => value || '—'))
  await block.locator('summary').click()
  await expect(block.locator('dd')).toHaveCount(fields.length)
  for (const value of fields.map(({ value }) => value || '—')) {
    await expect(block.locator('dd', { hasText: value }).first()).toBeVisible()
  }
}

test('@smoke a Jira CSV keeps every column and the issue page lists them', async ({ page }) => {
  await seed(page, appData({ projects: [project('p1', 'Bike calculator')] }))
  await page.goto('/data')

  await importCsv(page, 'fields.csv', FIRST_CSV, 'Imported fields.csv into Bike calculator. Added 1 and updated 0.')

  const imported = itemIn(await storedItems(page), 'p1', 'BIKE-88')
  expect(imported.jiraFields).toEqual(IMPORTED_FIELDS)

  await openImportedIssue(page)
  await expectFieldList(page, IMPORTED_FIELDS)

  await page.reload()
  await expectFieldList(page, IMPORTED_FIELDS)
})

test('@smoke reimport replaces columns from the new file and keeps the ones it leaves out', async ({ page }) => {
  const elsewhere = workItem({
    id: 'w-other',
    projectId: 'p2',
    title: 'Same key elsewhere',
    jiraIssueKey: 'BIKE-88',
    jiraFields: [{ name: 'Labels', value: 'do-not-touch' }],
  })
  await seed(page, appData({
    projects: [project('p1', 'Bike calculator'), project('p2', 'Other bike')],
    workItems: [elsewhere],
  }))
  await page.goto('/data')

  await importCsv(page, 'fields.csv', FIRST_CSV, 'Imported fields.csv into Bike calculator. Added 1 and updated 0.')
  const added = itemIn(await storedItems(page), 'p1', 'BIKE-88')
  expect(added.jiraFields).toEqual(IMPORTED_FIELDS)

  await importCsv(page, 'update.csv', SECOND_CSV, 'Imported update.csv into Bike calculator. Added 0 and updated 1.')
  const items = await storedItems(page)
  expect(items).toHaveLength(2)
  const updated = itemIn(items, 'p1', 'BIKE-88')
  expect(updated.id).toBe(added.id)
  expect(updated.jiraFields).toEqual(MERGED_FIELDS)
  expect(itemIn(items, 'p2', 'BIKE-88').jiraFields).toEqual([{ name: 'Labels', value: 'do-not-touch' }])

  await openImportedIssue(page)
  await expectFieldList(page, MERGED_FIELDS)
})

test('an issue without Jira columns does not show a fields list', async ({ page }) => {
  await seed(page, appData({
    projects: [project('p1', 'Bike calculator')],
    workItems: [
      workItem({ id: 'w-none', title: 'Local only' }),
      workItem({ id: 'w-empty', title: 'Empty field list', jiraFields: [] }),
      workItem({
        id: 'w-fields',
        title: 'Has fields',
        jiraIssueKey: 'BIKE-9',
        jiraFields: [
          { name: 'Labels', value: 'frontend' },
          { name: 'Labels', value: '' },
          { name: '', value: 'kept' },
        ],
      }),
    ],
  }))

  await page.goto('/projects/p1/issues/w-none')
  await expect(page.getByRole('heading', { name: 'Local only', exact: true })).toBeVisible()
  await expect(page.locator('.issue-page-jira-fields')).toHaveCount(0)

  await page.goto('/projects/p1/issues/w-empty')
  await expect(page.getByRole('heading', { name: 'Empty field list', exact: true })).toBeVisible()
  await expect(page.locator('.issue-page-jira-fields')).toHaveCount(0)

  await page.goto('/projects/p1/issues/w-fields')
  await expectFieldList(page, [
    { name: 'Labels', value: 'frontend' },
    { name: 'Labels', value: '' },
    { name: '', value: 'kept' },
  ])
})

test('stored Jira fields that are not text are left unread', async ({ page }) => {
  const raw = JSON.stringify(appData({
    projects: [project('p1', 'Bike calculator')],
    workItems: [workItem({
      id: 'w-bad',
      title: 'Broken fields',
      jiraIssueKey: 'BIKE-1',
      jiraFields: [{ name: 'Labels', value: 1 }],
    })],
  }))
  await seed(page, JSON.parse(raw))
  await page.goto('/')

  await expect(page.getByRole('alert')).toContainText("Your saved data couldn't be read")
  await expect(page.getByRole('heading', { name: 'Broken fields' })).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('sprintlab:data'))).toBe(raw)
})
