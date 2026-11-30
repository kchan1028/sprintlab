import { expect, test, type Page } from '@playwright/test'

// @covers src/features/workItems/**
// @covers src/domain/types.ts
// @covers src/repository/validate.ts
// @covers src/index.css

const NOW = '2026-11-01T00:00:00.000Z'
const DEFAULT_COLUMNS = ['backlog', 'ready', 'in_progress', 'review', 'done']
const DEFAULT_HEADINGS = ['Backlog (0)', 'Ready (0)', 'In Progress (0)', 'Review (0)', 'Done (0)']

function project(id: string, name: string, extra: Record<string, unknown> = {}) {
  return { id, name, description: '', createdAt: NOW, updatedAt: NOW, ...extra }
}

function workItem(overrides: Record<string, unknown>) {
  return {
    id: 'w1',
    projectId: 'p1',
    type: 'story',
    title: 'Check dimensions',
    description: '',
    priority: 'medium',
    acceptanceCriteria: [] as string[],
    status: 'custom:1',
    sprintId: null as string | null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

function data(projects: ReturnType<typeof project>[], workItems: ReturnType<typeof workItem>[] = []) {
  return { schemaVersion: 1, projects, workItems, sprints: [] }
}

async function seed(page: Page, stored: unknown, key: string) {
  await page.addInitScript(([json, seedKey]) => {
    if (!sessionStorage.getItem(seedKey)) {
      localStorage.setItem('sprintlab:data', json)
      sessionStorage.setItem(seedKey, '1')
    }
  }, [JSON.stringify(stored), key] as const)
}

async function columnStatuses(page: Page) {
  return page.locator('.board-column').evaluateAll((columns) => columns.map((column) => column.getAttribute('data-status')))
}

async function openReorder(page: Page) {
  await page.getByText('Reorder columns', { exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Column' })).toBeVisible()
}

test('reordering columns is saved on that project and restored after reload', { tag: '@smoke' }, async ({ page }) => {
  const qa = { id: 'custom:1', name: 'QA', category: 'review' }
  await seed(page, data([
    project('p1', 'Bike calculator', { customStatuses: [qa] }),
    project('p2', 'Other'),
  ], [workItem({})]), 'board-order-reorder')
  await page.goto('/projects/p1')

  await expect(page.locator('.board-column h3')).toHaveText([
    'Backlog (0)', 'Ready (0)', 'In Progress (0)', 'Review (0)', 'Done (0)', 'QA (1)',
  ])
  await openReorder(page)
  const column = page.getByRole('combobox', { name: 'Column' })
  await column.selectOption('custom:1')
  await page.getByRole('button', { name: 'Move left' }).click()
  await page.getByRole('button', { name: 'Move left' }).click()

  const headings = ['Backlog (0)', 'Ready (0)', 'In Progress (0)', 'QA (1)', 'Review (0)', 'Done (0)']
  const order = ['backlog', 'ready', 'in_progress', 'custom:1', 'review', 'done']
  await expect(page.locator('.board-column h3')).toHaveText(headings)
  await expect(page.getByRole('navigation', { name: 'Board columns' }).getByRole('link')).toHaveText(headings)
  expect(await columnStatuses(page)).toEqual(order)
  await expect(column.locator('option:checked')).toHaveText('4. QA')
  await expect(page.locator('.board-order [aria-live="polite"]')).toHaveText('QA moved to position 4 of 6.')
  await expect(page.getByRole('region', { name: /^QA/ }).getByRole('link', { name: 'Check dimensions' })).toBeVisible()
  await expect(page.getByRole('region', { name: /^Done/ }).getByRole('link', { name: 'Check dimensions' })).toHaveCount(0)

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sprintlab:data') ?? 'null'))
  expect(saved.projects.find((item: { id: string }) => item.id === 'p1').boardStatusOrder).toEqual(order)
  expect(saved.projects.find((item: { id: string }) => item.id === 'p2').boardStatusOrder).toBeUndefined()

  await page.reload()
  await expect(page.locator('.board-column h3')).toHaveText(headings)
  expect(await columnStatuses(page)).toEqual(order)
  await expect(page.getByRole('region', { name: /^QA/ }).getByRole('link', { name: 'Check dimensions' })).toBeVisible()

  await page.goto('/projects/p2')
  await expect(page.locator('.board-column h3')).toHaveText(DEFAULT_HEADINGS)
  expect(await columnStatuses(page)).toEqual(DEFAULT_COLUMNS)

  await page.goto('/projects/p1')
  await expect(page.locator('.board-column h3')).toHaveText(headings)
  expect(await columnStatuses(page)).toEqual(order)
})

test('a saved column order is restored, with unknown ids dropped and missing columns kept', { tag: '@smoke' }, async ({ page }) => {
  const qa = { id: 'custom:1', name: 'QA', category: 'review' }
  await seed(page, data([
    project('p1', 'Bike calculator', {
      customStatuses: [qa],
      boardStatusOrder: ['done', 'custom:1', 'done', 'custom:9', 'backlog'],
    }),
    project('p2', 'Other', { boardStatusOrder: [] }),
  ], [workItem({})]), 'board-order-saved')
  await page.goto('/projects/p1')

  const headings = ['Done (0)', 'QA (1)', 'Backlog (0)', 'Ready (0)', 'In Progress (0)', 'Review (0)']
  await expect(page.locator('.board-column')).toHaveCount(6)
  await expect(page.locator('.board-column h3')).toHaveText(headings)
  await expect(page.getByRole('navigation', { name: 'Board columns' }).getByRole('link')).toHaveText(headings)
  expect(await columnStatuses(page)).toEqual(['done', 'custom:1', 'backlog', 'ready', 'in_progress', 'review'])
  await expect(page.locator('.board-column[data-status="custom:9"]')).toHaveCount(0)
  await expect(page.getByRole('region', { name: /^QA/ }).getByRole('link', { name: 'Check dimensions' })).toBeVisible()

  await page.reload()
  expect(await columnStatuses(page)).toEqual(['done', 'custom:1', 'backlog', 'ready', 'in_progress', 'review'])

  await page.goto('/projects/p2')
  await expect(page.locator('.board-column')).toHaveCount(5)
  await expect(page.locator('.board-column h3')).toHaveText(DEFAULT_HEADINGS)
  expect(await columnStatuses(page)).toEqual(DEFAULT_COLUMNS)
})

test('move stops at the ends, announces the new position, and dims the blocked control', async ({ page }) => {
  await seed(page, data([project('p1', 'Bike calculator')], [workItem({ status: 'backlog' })]), 'board-order-ends')
  await page.goto('/projects/p1')
  await openReorder(page)

  const column = page.getByRole('combobox', { name: 'Column' })
  const moveLeft = page.getByRole('button', { name: 'Move left' })
  const moveRight = page.getByRole('button', { name: 'Move right' })
  const announcement = page.locator('.board-order [aria-live="polite"]')
  await expect(column).toHaveValue('backlog')
  await expect(moveLeft).toHaveAttribute('aria-disabled', 'true')
  await expect(moveLeft).toHaveCSS('opacity', '0.55')
  await expect(moveLeft).toHaveCSS('cursor', 'default')
  await expect(moveRight).toHaveAttribute('aria-disabled', 'false')
  await expect(moveRight).toHaveCSS('opacity', '1')
  await expect(moveRight).toHaveCSS('cursor', 'pointer')

  // aria-disabled leaves the button clickable; the move is a no-op at the end.
  await moveLeft.click({ force: true })
  expect(await columnStatuses(page)).toEqual(DEFAULT_COLUMNS)
  await expect(announcement).toHaveText('')

  await column.selectOption('done')
  await expect(moveRight).toHaveAttribute('aria-disabled', 'true')
  await expect(moveRight).toHaveCSS('opacity', '0.55')
  await expect(moveRight).toHaveCSS('cursor', 'default')
  await moveRight.click({ force: true })
  expect(await columnStatuses(page)).toEqual(DEFAULT_COLUMNS)
  await expect(announcement).toHaveText('')

  await moveLeft.click()
  expect(await columnStatuses(page)).toEqual(['backlog', 'ready', 'in_progress', 'done', 'review'])
  await expect(announcement).toHaveText('Done moved to position 4 of 5.')
  await expect(column.locator('option:checked')).toHaveText('4. Done')
  await expect(moveLeft).toHaveAttribute('aria-disabled', 'false')
  await expect(moveRight).toHaveAttribute('aria-disabled', 'false')

  await column.selectOption('backlog')
  await expect(announcement).toHaveText('')
  await expect(moveLeft).toHaveAttribute('aria-disabled', 'true')
  await moveRight.click()
  expect(await columnStatuses(page)).toEqual(['ready', 'backlog', 'in_progress', 'done', 'review'])
  await expect(announcement).toHaveText('Backlog moved to position 2 of 5.')
})

test('a column order that is not a list of statuses leaves the save unread', async ({ page }) => {
  for (const boardStatusOrder of [['blocked'], 'done', [1]] as const) {
    const stored = JSON.stringify(data([project('p1', 'Bike calculator', { boardStatusOrder })]))
    await page.addInitScript((json) => {
      localStorage.setItem('sprintlab:data', json)
    }, stored)
    await page.goto('/')
    await expect(page.getByRole('heading', { name: "Your saved data couldn't be read" })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Bike calculator' })).toHaveCount(0)
    expect(await page.evaluate(() => localStorage.getItem('sprintlab:data'))).toBe(stored)
  }
})
