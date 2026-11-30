import { readFile } from 'node:fs/promises'
import { expect, test, type Download, type Page } from '@playwright/test'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

// @covers src/domain/jiraCsv.ts
// @covers src/domain/jiraImportPlan.ts
// @covers src/domain/completion.ts
// @covers src/domain/storyExport.ts
// @covers src/domain/types.ts
// @covers src/domain/workItem.ts
// @covers src/state/appReducer.ts
// @covers src/repository/validate.ts
// @covers src/features/data/**
// @covers src/features/workItems/**
// @covers src/features/sprints/**
// @covers src/features/projects/ProjectsPage.tsx
// @covers src/components/WorkProgress.tsx
// @covers src/index.css

const NOW = '2026-11-01T00:00:00.000Z'

const CUSTOM_CSV = [
  'Summary,Issue key,Status,Status Category',
  'Review it,BIKE-61,Code Review,In Progress',
  'Custom flow,BIKE-62,Waiting on vendor,In Progress',
  'Fresh,BIKE-63,To Do,To Do',
  'Odd one,BIKE-64,Mystery,',
  'Approved invoice,BIKE-66,Reconciled,Done',
  'Odd flow,BIKE-65,In Review,To Do',
  'Known column,BIKE-67,In Progress,In Progress',
].join('\n')

const CUSTOM_COLUMNS = [
  ['Code Review', 'review'],
  ['Waiting on vendor', 'in_progress'],
  ['To Do', 'backlog'],
  ['Mystery', 'backlog'],
  ['Reconciled', 'done'],
  ['In Review', 'backlog'],
] as const

function project(id: string, name: string, extra: Record<string, unknown> = {}) {
  return { id, name, description: '', createdAt: NOW, updatedAt: NOW, ...extra }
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

function sprint(overrides: Record<string, unknown>) {
  return {
    id: 's1',
    projectId: 'p1',
    name: 'Sprint 1',
    goal: 'Ship brakes',
    startDate: '2026-11-16',
    endDate: '2026-11-22',
    state: 'active',
    review: '',
    retro: { wentWell: '', toImprove: '', actions: '' },
    ...overrides,
  }
}

async function seed(page: Page, data: unknown, key: string) {
  await page.addInitScript(([stored, seedKey]) => {
    if (!sessionStorage.getItem(seedKey)) {
      localStorage.setItem('sprintlab:data', stored)
      sessionStorage.setItem(seedKey, '1')
    }
  }, [JSON.stringify(data), key] as const)
}

async function stored(page: Page) {
  return JSON.parse((await page.evaluate(() => localStorage.getItem('sprintlab:data'))) ?? 'null')
}

async function uploadCsv(page: Page, name: string, contents: string) {
  await page.getByLabel('Jira CSV file (.csv)').setInputFiles({
    name,
    mimeType: 'text/csv',
    buffer: Buffer.from(contents, 'utf8'),
  })
}

function column(page: Page, name: RegExp) {
  return page.getByRole('region', { name })
}

async function labelColor(page: Page, name: string) {
  const color = await page.evaluate(`(() => {
    const heading = [...document.querySelectorAll('.board-column h3')].find((el) => (el.textContent || '').trim().startsWith(${JSON.stringify(name)}))
    const label = heading && heading.querySelector('.column-label')
    return label ? getComputedStyle(label).color : ''
  })()`)
  expect(color).toBeTruthy()
  return color
}

async function pdfText(download: Download) {
  const path = await download.path()
  expect(path).toBeTruthy()
  const bytes = new Uint8Array(await readFile(path!))
  const pdf = await getDocument({ data: bytes, disableFontFace: true }).promise
  const pages: string[] = []
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const content = await (await pdf.getPage(number)).getTextContent()
    pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '))
  }
  return pages.join(' ').replace(/\s+/g, ' ')
}

test('@smoke a Jira import adds a column for each unmatched status and reuses it on the next import', async ({ page }) => {
  await seed(page, {
    schemaVersion: 1,
    projects: [project('p1', 'Bike calculator'), project('p2', 'Keep me')],
    workItems: [],
    sprints: [],
  }, 'custom-status-import')
  await page.goto('/data')

  await uploadCsv(page, 'statuses.csv', CUSTOM_CSV)
  await expect(page.getByRole('heading', { name: '7 issues ready to import from statuses.csv' })).toBeVisible()
  await expect(page.getByText(/This import will add/)).toHaveCount(0)
  await page.getByLabel('Destination project').selectOption({ label: 'Keep me' })
  await expect(page.getByText(
    'This import will add statuses to Keep me (Code Review, Waiting on vendor, To Do, Mystery, Reconciled, In Review).',
  )).toBeVisible()
  await expect(page.getByRole('list', { name: 'Statuses placed by Jira’s Status Category' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported statuses.csv into Keep me. Added 7 and updated 0.')

  const saved = await stored(page)
  const statuses = saved.projects.find((item: { id: string }) => item.id === 'p2').customStatuses
  expect(statuses.map(({ name, category }: { name: string; category: string }) => [name, category])).toEqual(
    CUSTOM_COLUMNS.map(([name, category]) => [name, category]),
  )
  expect(saved.projects.find((item: { id: string }) => item.id === 'p1').customStatuses).toBeUndefined()
  expect(saved.workItems.find((item: { jiraIssueKey: string }) => item.jiraIssueKey === 'BIKE-67').status).toBe('in_progress')
  expect(saved.workItems.find((item: { jiraIssueKey: string }) => item.jiraIssueKey === 'BIKE-62').status).toBe('custom:2')
  expect(saved.workItems.find((item: { jiraIssueKey: string }) => item.jiraIssueKey === 'BIKE-66').status).toBe('custom:5')

  await page.goto('/')
  await expect(page.getByRole('progressbar', { name: 'Project work for Keep me' })).toHaveAttribute('aria-valuetext', '1 of 7 items done')
  await page.getByRole('link', { name: 'Keep me' }).click()

  const board = page.locator('.board')
  await expect(board).toHaveAttribute('data-custom-statuses', 'true')
  await expect(column(page, /^Code Review/)).toHaveAttribute('data-status', 'custom:1')
  await expect(column(page, /^Code Review/)).toHaveAttribute('data-category', 'review')
  await expect(column(page, /^Waiting on vendor/)).toHaveAttribute('data-category', 'in_progress')
  await expect(column(page, /^Reconciled/)).toHaveAttribute('data-category', 'done')
  await expect(column(page, /^In Review/)).toHaveAttribute('data-category', 'backlog')
  await expect(column(page, /^Code Review/).getByRole('heading', { name: 'Review it' })).toBeVisible()
  await expect(column(page, /^Waiting on vendor/).getByRole('heading', { name: 'Custom flow' })).toBeVisible()
  await expect(column(page, /^To Do/).getByRole('heading', { name: 'Fresh' })).toBeVisible()
  await expect(column(page, /^Mystery/).getByRole('heading', { name: 'Odd one' })).toBeVisible()
  await expect(column(page, /^Reconciled/).getByRole('heading', { name: 'Approved invoice' })).toBeVisible()
  await expect(column(page, /^In Review/).getByRole('heading', { name: 'Odd flow' })).toBeVisible()
  await expect(column(page, /^In Progress/).getByRole('heading', { name: 'Known column' })).toBeVisible()
  await expect(column(page, /^Backlog/).getByRole('heading', { name: 'Odd flow' })).toHaveCount(0)

  const vendorCard = column(page, /^Waiting on vendor/).locator('.card').filter({ has: page.getByRole('heading', { name: 'Custom flow', exact: true }) })
  await expect(vendorCard.locator('.card-status')).toHaveText('Jira status: Waiting on vendor')
  await vendorCard.getByRole('link', { name: 'Custom flow', exact: true }).click()
  const vendor = page.getByLabel('Status', { exact: true })
  await expect(vendor.locator('option')).toHaveText([
    'Backlog', 'Ready', 'In Progress', 'Review', 'Done',
    ...CUSTOM_COLUMNS.map(([name]) => name),
  ])
  await expect(vendor.locator('option:checked')).toHaveText('Waiting on vendor')
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(column(page, /^Waiting on vendor/)).toBeVisible()
  expect(await labelColor(page, 'Waiting on vendor')).toBe(await labelColor(page, 'In Progress'))
  expect(await labelColor(page, 'Reconciled')).toBe(await labelColor(page, 'Done'))
  expect(await labelColor(page, 'Code Review')).toBe(await labelColor(page, 'Backlog'))
  expect(await labelColor(page, 'Waiting on vendor')).not.toBe(await labelColor(page, 'Backlog'))

  await page.setViewportSize({ width: 1100, height: 800 })
  const row = await page.evaluate(`(() => {
    const board = document.querySelector('.board')
    const columns = [...board.querySelectorAll('.board-column')].filter((el) => getComputedStyle(el).display !== 'none')
    const tops = new Set(columns.map((el) => Math.round(el.getBoundingClientRect().top)))
    return { oneRow: tops.size === 1, scrolls: board.scrollWidth > board.clientWidth }
  })()`)
  expect(row).toEqual({ oneRow: true, scrolls: true })
  await expect(page.locator('.board-column[data-status="ready"]')).toBeHidden()
  await expect(column(page, /^Waiting on vendor/)).toBeVisible()
  expect(await page.evaluate('document.documentElement.scrollWidth > window.innerWidth')).toBe(false)

  await page.setViewportSize({ width: 1600, height: 900 })
  await expect(page.locator('.board')).toHaveAttribute('tabindex', '0')
  await expect(page.locator('.board')).not.toHaveAttribute('role')
  await expect(page.getByRole('region', { name: 'Board', exact: true })).toHaveCount(1)
  const wide = await page.evaluate(`(() => {
    const board = document.querySelector('.board')
    const columns = [...board.querySelectorAll('.board-column')].filter((el) => getComputedStyle(el).display !== 'none')
    const tops = new Set(columns.map((el) => Math.round(el.getBoundingClientRect().top)))
    return {
      oneRow: tops.size === 1,
      scrolls: board.scrollWidth > board.clientWidth,
      pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
      tabIndex: board.tabIndex,
    }
  })()`)
  expect(wide).toEqual({ oneRow: true, scrolls: true, pageOverflow: false, tabIndex: 0 })
  const wideJumps = page.getByRole('navigation', { name: 'Board columns' })
  await expect(wideJumps).toBeVisible()
  await expect(wideJumps.getByRole('link', { name: 'Ready (0)' })).toBeVisible()
  await wideJumps.getByRole('link', { name: 'Ready (0)' }).click()
  await expect(page.locator('#column-ready')).toBeInViewport()
  await expect(page.locator('#column-ready')).toBeFocused()

  await page.reload()
  await expect(column(page, /^Waiting on vendor/).getByRole('heading', { name: 'Custom flow' })).toBeVisible()

  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('/projects/p1')
  await expect(page.locator('.board')).toHaveAttribute('data-custom-statuses', 'false')
  await expect(page.locator('.board-column')).toHaveCount(5)
  await expect(page.getByRole('heading', { name: /^Code Review/ })).toHaveCount(0)

  await page.goto('/data')
  await uploadCsv(page, 'again.csv', 'Summary,Issue key,Status\nNew title,BIKE-62,  waiting on Vendor  \n')
  await page.getByLabel('Destination project').selectOption({ label: 'Keep me' })
  await expect(page.getByText(/This import will add/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported again.csv into Keep me. Added 0 and updated 1.')
  const again = await stored(page)
  expect(again.projects.find((item: { id: string }) => item.id === 'p2').customStatuses).toEqual(statuses)
  expect(again.workItems.find((item: { jiraIssueKey: string }) => item.jiraIssueKey === 'BIKE-62')).toMatchObject({
    title: 'New title',
    status: 'custom:2',
  })

  await page.goto('/projects/p2?sprint=all')
  await expect(column(page, /^Waiting on vendor/).getByRole('heading', { name: 'New title' })).toBeVisible()
  await expect(page.locator('.board-column')).toHaveCount(11)
})

test('a built-in status name that disagrees with its Jira category stays on that category’s column', async ({ page }) => {
  await seed(page, {
    schemaVersion: 1,
    projects: [project('p1', 'Bike calculator')],
    workItems: [],
    sprints: [],
  }, 'custom-status-conflict')
  await page.goto('/data')
  await uploadCsv(page, 'conflict.csv', 'Summary,Issue key,Status,Status Category\nNamed review,BIKE-70,Review,To Do\n')
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText(/This import will add/)).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Statuses placed by Jira’s Status Category' })).toHaveText(
    '“Review” is in Jira’s To Do category, so it will be imported to Backlog.',
  )
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported conflict.csv into Bike calculator. Added 1 and updated 0.')

  const saved = await stored(page)
  expect(saved.projects[0].customStatuses).toBeUndefined()
  expect(saved.workItems[0]).toMatchObject({ title: 'Named review', status: 'backlog' })
  await page.goto('/projects/p1')
  await expect(column(page, /^Backlog/).getByRole('heading', { name: 'Named review' })).toBeVisible()
  await expect(page.locator('.board')).toHaveAttribute('data-custom-statuses', 'false')
})

test('@smoke a done-category status counts as done on the sprint, and other custom statuses carry over', async ({ page }) => {
  const customStatuses = [
    { id: 'custom:1', name: 'Waiting on vendor', category: 'in_progress' },
    { id: 'custom:2', name: 'Reconciled', category: 'done' },
  ]
  await seed(page, {
    schemaVersion: 1,
    projects: [project('p1', 'Bike calculator', { customStatuses })],
    workItems: [
      workItem({ id: 'w-vendor', title: 'Vendor wait', status: 'custom:1', sprintId: 's1' }),
      workItem({ id: 'w-open', title: 'Still open', status: 'backlog', sprintId: 's1' }),
      workItem({ id: 'w-settled', title: 'Settled', status: 'custom:2', sprintId: 's1', description: 'Paid.' }),
    ],
    sprints: [sprint({})],
  }, 'custom-status-sprint')
  await page.goto('/projects/p1/sprints')

  const progress = page.getByRole('progressbar', { name: 'Sprint work for Sprint 1' })
  await expect(progress).toHaveAttribute('aria-valuetext', '1 of 3 items done')
  const breakdown = page.locator('.current-sprint .status-breakdown')
  await expect(breakdown.locator('div', { has: page.locator('dt', { hasText: /^Reconciled$/ }) }).locator('dd')).toHaveText('1')
  await expect(breakdown.locator('div', { has: page.locator('dt', { hasText: /^Waiting on vendor$/ }) }).locator('dd')).toHaveText('1')
  await expect(breakdown.locator('dt', { hasText: /^Waiting on vendor$/ })).toHaveCSS('overflow-wrap', 'anywhere')

  await page.getByRole('link', { name: 'View sprint board', exact: true }).click()

  async function moveTo(title: string, label: string) {
    await page.getByRole('link', { name: title, exact: true }).click()
    const status = page.getByLabel('Status', { exact: true })
    await status.selectOption({ label })
    await expect(status.locator('option:checked')).toHaveText(label)
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeFocused()
    await expect(page.locator('.issue-page').getByRole('status')).toHaveText(`Moved to ${label}.`)
    await page.getByRole('link', { name: 'Back to board' }).click()
    await expect(page.locator('.move-feedback')).toHaveCount(0)
    await expect(page.locator('.card').filter({ has: page.getByRole('heading', { name: title, exact: true }) }).locator('.card-status')).toHaveText(`Status: ${label}`)
  }

  await moveTo('Still open', 'Waiting on vendor')
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  await expect(progress).toHaveAttribute('aria-valuetext', '1 of 3 items done')
  await page.getByRole('link', { name: 'Board', exact: true }).click()

  await moveTo('Vendor wait', 'Reconciled')
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  await expect(progress).toHaveAttribute('aria-valuetext', '2 of 3 items done')

  await page.getByText('Sprint actions', { exact: true }).click()
  await page.getByRole('button', { name: 'Complete Sprint 1', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Complete Sprint 1?' })).toBeVisible()
  await expect(page.getByText('2 done · 1 unfinished item. Done items stay in this sprint as a record.')).toBeVisible()
  await page.getByRole('button', { name: 'Complete sprint', exact: true }).click()
  await expect(page.locator('.announcement')).toHaveText('Sprint 1 completed. 1 unfinished item moved to the product backlog.')

  const after = await stored(page)
  expect(after.workItems.find((item: { id: string }) => item.id === 'w-open')).toMatchObject({ status: 'custom:1', sprintId: null })
  expect(after.workItems.find((item: { id: string }) => item.id === 'w-vendor')).toMatchObject({ status: 'custom:2', sprintId: 's1' })
  expect(after.workItems.find((item: { id: string }) => item.id === 'w-settled')).toMatchObject({ status: 'custom:2', sprintId: 's1' })
  await page.goto('/projects/p1?sprint=all')
  await expect(column(page, /^Reconciled/).getByRole('heading', { name: 'Vendor wait' })).toBeVisible()
  await expect(column(page, /^Waiting on vendor/).getByRole('heading', { name: 'Still open' })).toBeVisible()

  const downloadPromise = page.waitForEvent('download')
  await column(page, /^Reconciled/).getByRole('link', { name: 'Settled', exact: true }).click()
  await page.getByRole('button', { name: 'Export Settled as PDF' }).click()
  const pdf = await pdfText(await downloadPromise)
  expect(pdf).toContain('Status Reconciled')
  expect(pdf).toContain('Settled')

  await page.goto('/projects/p1/issues/w-open')
  const status = page.getByLabel('Status', { exact: true })
  await expect(status).toHaveValue('custom:1')
  await expect(status.locator('option')).toHaveText(['Backlog', 'Ready', 'In Progress', 'Review', 'Done', 'Waiting on vendor', 'Reconciled'])
  await status.selectOption('custom:2')
  await expect(page.locator('.issue-page').getByRole('status')).toHaveText('Moved to Reconciled.')
  await expect(status).toHaveValue('custom:2')
  expect((await stored(page)).workItems.find((item: { id: string }) => item.id === 'w-open')).toMatchObject({
    status: 'custom:2',
    sprintId: null,
  })
})

test('a completed sprint keeps its status when a reimport would add a new column', async ({ page }) => {
  await seed(page, {
    schemaVersion: 1,
    projects: [project('p1', 'Bike calculator', {
      customStatuses: [{ id: 'custom:1', name: 'Waiting on vendor', category: 'in_progress' }],
    })],
    workItems: [
      workItem({
        id: 'w-done',
        title: 'Old brakes',
        description: 'Jira issue BIKE-53',
        status: 'custom:1',
        sprintId: 's1',
        jiraIssueKey: 'BIKE-53',
      }),
      workItem({
        id: 'w-active',
        title: 'Old tires',
        status: 'ready',
        sprintId: 's2',
        jiraIssueKey: 'BIKE-54',
      }),
    ],
    sprints: [
      sprint({ state: 'completed' }),
      sprint({ id: 's2', name: 'Sprint 2', state: 'active' }),
    ],
  }, 'custom-status-completed')
  await page.goto('/data')
  await uploadCsv(
    page,
    'issues.csv',
    'Summary,Issue key,Status,Status Category\nFix brakes,BIKE-53,Reconciled,Done\nFix tires,BIKE-54,Reconciled,Done\n',
  )
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText('This import will add a status to Bike calculator (Reconciled).')).toBeVisible()
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported issues.csv into Bike calculator. Added 0 and updated 2.')

  const saved = await stored(page)
  expect(saved.projects[0].customStatuses.map(({ name }: { name: string }) => name)).toEqual(['Waiting on vendor', 'Reconciled'])
  expect(saved.workItems.find((item: { id: string }) => item.id === 'w-done')).toMatchObject({
    title: 'Fix brakes',
    status: 'custom:1',
    sprintId: 's1',
  })
  expect(saved.workItems.find((item: { id: string }) => item.id === 'w-active')).toMatchObject({
    title: 'Fix tires',
    status: 'custom:2',
    sprintId: 's2',
  })

  await page.goto('/projects/p1?sprint=all')
  await expect(column(page, /^Waiting on vendor/).getByRole('heading', { name: 'Fix brakes' })).toBeVisible()
  await expect(column(page, /^Reconciled/).getByRole('heading', { name: 'Fix tires' })).toBeVisible()
  await expect(column(page, /^Reconciled/).getByRole('heading', { name: 'Fix brakes' })).toHaveCount(0)
  await expect(column(page, /^Waiting on vendor/).locator('.card-status')).toHaveText('Jira status: Reconciled')
})

test('stored custom statuses load only when the item’s project defines them', async ({ page }) => {
  const valid = {
    schemaVersion: 1,
    projects: [project('p1', 'Bike calculator', {
      customStatuses: [{ id: 'custom:1', name: 'Waiting on vendor', category: 'in_progress' }],
    })],
    workItems: [workItem({ title: 'Vendor wait', status: 'custom:1' })],
    sprints: [],
  }
  await seed(page, {
    ...valid,
    workItems: [workItem({ projectId: 'p2', title: 'Vendor wait', status: 'custom:1' })],
    projects: [
      valid.projects[0],
      project('p2', 'Keep me'),
    ],
  }, 'custom-status-orphan')
  await page.goto('/projects/p2')
  await expect(page.getByRole('heading', { name: "Your saved data couldn't be read" })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Vendor wait' })).toHaveCount(0)

  await seed(page, {
    schemaVersion: 1,
    projects: [project('p1', 'Bike calculator', {
      customStatuses: [{ id: 'custom:1', name: 'Done', category: 'done' }],
    })],
    workItems: [],
    sprints: [],
  }, 'custom-status-builtin-name')
  await page.goto('/projects/p1')
  await expect(page.getByRole('heading', { name: "Your saved data couldn't be read" })).toBeVisible()
})
