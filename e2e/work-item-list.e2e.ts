import { expect, test, type Page } from '@playwright/test'

// @covers src/features/workItems/WorkItemList.tsx
// @covers src/features/workItems/WorkItemsSection.tsx
// @covers src/features/workItems/WorkItemPage.tsx
// @covers src/domain/planning.ts
// @covers src/index.css

const NOW = '2026-11-01T00:00:00.000Z'
const LONG_TITLE = `Wrap-${'LongToken'.repeat(12)}`

function project(id: string, name: string, extra: Record<string, unknown> = {}) {
  return { id, name, description: '', createdAt: NOW, updatedAt: NOW, ...extra }
}

function sprint(id: string, name: string, state: string) {
  return {
    id,
    projectId: 'p1',
    name,
    goal: '',
    startDate: '2026-11-01',
    endDate: '2026-11-14',
    state,
    review: '',
    retro: { wentWell: '', toImprove: '', actions: '' },
  }
}

function workItem(overrides: Record<string, unknown>) {
  return {
    id: 'w1',
    projectId: 'p1',
    type: 'story',
    title: 'Untitled',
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

function storedData() {
  return {
    schemaVersion: 1,
    projects: [
      project('p1', 'Bike calculator', {
        customStatuses: [{ id: 'custom:1', name: 'Blocked', category: 'in_progress' }],
      }),
      project('p2', 'Other bike'),
      project('p-empty', 'Empty project'),
    ],
    sprints: [
      sprint('s1', 'Sprint 1', 'active'),
      sprint('s2', 'Sprint 2', 'planned'),
      sprint('s0', 'Sprint 0', 'completed'),
    ],
    workItems: [
      workItem({
        id: 'w-crash',
        type: 'bug',
        title: 'Fix crash',
        priority: 'critical',
        status: 'backlog',
        sprintId: 's1',
        jiraIssueKey: 'BIKE-9',
        jiraFields: [
          { name: 'Priority', value: 'P1' },
          { name: ' Status ', value: ' In Review ' },
        ],
      }),
      workItem({
        id: 'w-blocked',
        title: 'Waiting on design',
        priority: 'high',
        status: 'custom:1',
        sprintId: 's1',
      }),
      workItem({
        id: 'w-long',
        title: LONG_TITLE,
        priority: 'low',
        status: 'in_progress',
        sprintId: 's1',
      }),
      workItem({
        id: 'w-export',
        title: 'Export data',
        priority: 'medium',
        status: 'backlog',
        sprintId: null,
      }),
      workItem({
        id: 'w-ready',
        title: 'Ready locally',
        priority: 'low',
        status: 'ready',
        sprintId: null,
        jiraFields: [
          { name: 'status', value: '   ' },
          { name: 'Status', value: 'Ignored second' },
        ],
      }),
      workItem({
        id: 'w-old',
        title: 'Old work',
        priority: 'low',
        status: 'done',
        sprintId: 's0',
      }),
      workItem({
        id: 'w-other',
        projectId: 'p2',
        title: 'Other project issue',
      }),
    ],
  }
}

async function seed(page: Page) {
  await page.addInitScript((stored) => {
    if (!sessionStorage.getItem('work-item-list-seeded')) {
      localStorage.setItem('sprintlab:data', stored)
      sessionStorage.setItem('work-item-list-seeded', '1')
    }
  }, JSON.stringify(storedData()))
}

function row(page: Page, title: string) {
  return page.getByRole('list', { name: 'Work items' }).getByRole('listitem').filter({
    has: page.getByRole('link', { name: title, exact: true }),
  })
}

function searchParams(page: Page) {
  return new URL(page.url()).searchParams
}

function listLayout(title: string) {
  return `(() => {
    const title = ${JSON.stringify(title)}
    const listEl = document.querySelector('.work-item-list')
    const item = [...(listEl?.querySelectorAll('li') ?? [])].find((entry) => entry.textContent?.includes(title))
    const group = document.querySelector('.work-view-controls')
    const pressed = group?.querySelector('button[aria-pressed="true"]')
    const idle = group?.querySelector('button[aria-pressed="false"]')
    const second = listEl?.querySelector('li + li')
    if (!item || !pressed || !idle || !second) return null
    const pressedStyle = getComputedStyle(pressed)
    const idleStyle = getComputedStyle(idle)
    return {
      pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      itemOverflow: item.scrollWidth > item.clientWidth + 1,
      pressedBg: pressedStyle.backgroundColor,
      idleBg: idleStyle.backgroundColor,
      pressedWeight: pressedStyle.fontWeight,
      borderTop: getComputedStyle(second).borderTopWidth,
    }
  })()`
}

type ListLayout = {
  pageOverflow: boolean
  itemOverflow: boolean
  pressedBg: string
  idleBg: string
  pressedWeight: string
  borderTop: string
}

test('list view keeps the sprint filter and returns to it from an issue', { tag: '@smoke' }, async ({ page }) => {
  await seed(page)
  await page.goto('/projects/p1')

  const views = page.getByRole('group', { name: 'Work item view' })
  const boardButton = views.getByRole('button', { name: 'Board' })
  const listButton = views.getByRole('button', { name: 'List' })
  await expect(boardButton).toHaveAttribute('aria-pressed', 'true')
  await expect(listButton).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.board')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Work items' })).toHaveCount(0)
  await expect(page.getByLabel('Show')).toHaveValue('s1')
  await expect(page.locator('.board').getByRole('link', { name: 'Fix crash', exact: true })).toHaveAttribute(
    'href',
    '/projects/p1/issues/w-crash',
  )

  await listButton.press('Enter')
  await expect(page).toHaveURL(/\/projects\/p1\?view=list$/)
  await expect(listButton).toHaveAttribute('aria-pressed', 'true')
  await expect(boardButton).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.board')).toHaveCount(0)

  const list = page.getByRole('list', { name: 'Work items' })
  await expect(list.getByRole('link')).toHaveText(['Fix crash', 'Waiting on design', LONG_TITLE])
  const crash = row(page, 'Fix crash')
  await expect(crash.getByRole('link', { name: 'Fix crash', exact: true })).toHaveAttribute(
    'href',
    '/projects/p1/issues/w-crash?view=list',
  )
  await expect(crash).toContainText('BIKE-9')
  await expect(crash).toContainText('Jira status: In Review')
  await expect(crash).not.toContainText('Status:', { ignoreCase: false })
  await expect(crash).not.toContainText('P1')
  await expect(crash).toContainText('Bug')
  await expect(crash).toContainText('Critical priority')
  await expect(crash).toContainText('Sprint: Sprint 1')
  await expect(page.locator('.filter-status')).toHaveText('Showing 3 of 6 items. Show all')

  await crash.getByRole('link', { name: 'Fix crash', exact: true }).click()
  await expect(page).toHaveURL(/\/projects\/p1\/issues\/w-crash\?view=list$/)
  const back = page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Back to list', exact: true })
  await expect(back).toHaveAttribute('href', '/projects/p1?view=list')
  await expect(page.getByRole('link', { name: 'Back to board' })).toHaveCount(0)
  await back.click()
  await expect(list.getByRole('link', { name: 'Fix crash', exact: true })).toBeVisible()
  await expect(page.getByLabel('Show')).toHaveValue('s1')
  expect(searchParams(page).get('view')).toBe('list')
  expect(searchParams(page).has('sprint')).toBe(false)

  await page.getByLabel('Show').selectOption({ label: 'Sprint 2 (Planned)' })
  await expect(page.getByText('No work items match this sprint filter.')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Work items' })).toHaveCount(0)
  await expect(page.locator('.filter-status')).toContainText('Showing 0 of 6 items.')
  expect(searchParams(page).get('sprint')).toBe('s2')
  expect(searchParams(page).get('view')).toBe('list')

  await boardButton.click()
  await expect(page.locator('.board')).toBeVisible()
  await expect(page.getByText('No work items match this sprint filter.')).toHaveCount(0)
  await expect(boardButton).toHaveAttribute('aria-pressed', 'true')
  await expect(listButton).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByLabel('Show')).toHaveValue('s2')
  expect(searchParams(page).get('sprint')).toBe('s2')
  expect(searchParams(page).has('view')).toBe(false)

  await page.reload()
  await expect(page.locator('.board')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Work items' })).toHaveCount(0)
  await expect(page.getByLabel('Show')).toHaveValue('s2')
  await expect(listButton).toHaveAttribute('aria-pressed', 'false')
})

test('a list row shows status, type, priority and sprint from the address', { tag: '@smoke' }, async ({ page }) => {
  await seed(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/projects/p1?sprint=none&view=list')

  const list = page.getByRole('list', { name: 'Work items' })
  await expect(page.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
  await expect(list.getByRole('link')).toHaveText(['Export data', 'Ready locally'])

  const exported = row(page, 'Export data')
  await expect(exported).toContainText('Status: Backlog')
  await expect(exported).toContainText('Story')
  await expect(exported).toContainText('Medium priority')
  await expect(exported).toContainText('No sprint assigned')
  await expect(exported).not.toContainText('BIKE-')

  const ready = row(page, 'Ready locally')
  await expect(ready).toContainText('Status: Ready')
  await expect(ready).not.toContainText('Jira status')
  await expect(ready).not.toContainText('Ignored second')
  await expect(ready).toContainText('No sprint assigned')

  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(list.getByRole('link')).toHaveText([
    'Fix crash',
    'Waiting on design',
    LONG_TITLE,
    'Export data',
    'Ready locally',
    'Old work',
  ])
  await expect(list.getByRole('link', { name: 'Other project issue' })).toHaveCount(0)
  expect(searchParams(page).get('sprint')).toBe('all')
  expect(searchParams(page).get('view')).toBe('list')
  await expect(page.locator('.filter-status')).toHaveCount(0)
  await expect(row(page, 'Waiting on design')).toContainText('Status: Blocked')
  await expect(row(page, 'Waiting on design')).toContainText('High priority')
  await expect(row(page, 'Waiting on design')).toContainText('Sprint: Sprint 1')
  await expect(row(page, 'Old work')).toContainText('Status: Done')
  await expect(row(page, 'Old work')).toContainText('Sprint: Sprint 0')
  await expect(row(page, 'Export data').getByRole('link')).toHaveAttribute(
    'href',
    '/projects/p1/issues/w-export?sprint=all&view=list',
  )

  const layout = (await page.evaluate(listLayout(LONG_TITLE))) as ListLayout | null
  expect(layout).not.toBeNull()
  expect(layout?.pageOverflow).toBe(false)
  expect(layout?.itemOverflow).toBe(false)
  expect(layout?.pressedBg).not.toBe(layout?.idleBg)
  expect(Number(layout?.pressedWeight)).toBeGreaterThanOrEqual(600)
  expect(parseFloat(layout?.borderTop ?? '0')).toBeGreaterThan(0)

  await page.reload()
  await expect(page.getByRole('list', { name: 'Work items' })).toBeVisible()
  await expect(page.getByLabel('Show')).toHaveValue('all')
  expect(searchParams(page).get('view')).toBe('list')

  await page.goto('/projects/p1?view=LIST')
  await expect(page.locator('.board')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Work item view' }).getByRole('button', { name: 'Board' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('list', { name: 'Work items' })).toHaveCount(0)

  await page.goto('/projects/p1?sprint=deleted&view=list')
  await expect(page.getByLabel('Show')).toHaveValue('all')
  await expect(page.getByRole('list', { name: 'Work items' }).getByRole('listitem')).toHaveCount(6)

  await page.goto('/projects/p1/issues/missing?view=list&sprint=none')
  await expect(page.getByRole('heading', { name: 'Issue not found' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Back to list', exact: true })).toHaveAttribute(
    'href',
    '/projects/p1?view=list&sprint=none',
  )
  await page.goto('/projects/p1/issues/missing?sprint=s1')
  await expect(page.getByRole('link', { name: 'Back to board', exact: true })).toHaveAttribute('href', '/projects/p1?sprint=s1')
  await expect(page.getByRole('link', { name: 'Back to list' })).toHaveCount(0)
})

test('an empty project has no list, and creating an item keeps the list view', async ({ page }) => {
  await seed(page)
  await page.goto('/projects/p-empty')
  await expect(page.getByText('No work items yet. New items start in Backlog.')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Work items' })).toHaveCount(0)
  await expect(page.getByText('No work items match this sprint filter.')).toHaveCount(0)

  await page.getByRole('button', { name: 'List' }).click()
  await expect(page).toHaveURL(/\/projects\/p-empty\?view=list$/)
  await expect(page.getByText('No work items yet. New items start in Backlog.')).toBeVisible()
  await expect(page.getByText('No work items match this sprint filter.')).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Work items' })).toHaveCount(0)

  await page.goto('/projects/p1?view=list&sprint=s2')
  await expect(page.getByText('No work items match this sprint filter.')).toBeVisible()
  await page.getByRole('button', { name: 'New work item' }).click()
  await page.getByLabel('Title (required)').fill('Write the notes')
  await page.getByRole('button', { name: 'Create work item' }).click()

  expect(searchParams(page).get('view')).toBe('list')
  expect(searchParams(page).get('sprint')).toBe('none')
  await expect(page.getByRole('button', { name: 'List' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('No work items match this sprint filter.')).toHaveCount(0)
  await expect(page.locator('.board')).toHaveCount(0)
  const created = row(page, 'Write the notes')
  await expect(created).toContainText('Status: Backlog')
  await expect(created).toContainText('Story')
  await expect(created).toContainText('Medium priority')
  await expect(created).toContainText('No sprint assigned')
  await expect(page.getByRole('list', { name: 'Work items' }).getByRole('link')).toHaveText([
    'Export data',
    'Ready locally',
    'Write the notes',
  ])
})

function filteredData(overrides: { assignees?: unknown[]; workItems?: unknown[] } = {}) {
  return {
    schemaVersion: 1,
    projects: [project('p1', 'Bike calculator')],
    sprints: [sprint('s1', 'Sprint 1', 'active'), sprint('s2', 'Sprint 2', 'planned')],
    assignees: overrides.assignees ?? [
      { id: 'a1', name: 'Jordan' },
      { id: 'a2', name: 'Sam' },
      { id: 'a3', name: 'Riley' },
    ],
    workItems: overrides.workItems ?? [
      workItem({ id: 'w-export', title: 'Export data', assigneeId: 'a1' }),
      workItem({ id: 'w-crash', title: 'Fix crash', assigneeId: 'a2', sprintId: 's1' }),
      workItem({ id: 'w-old', title: 'Old work' }),
      workItem({ id: 'w-mystery', title: 'Mystery', assigneeId: 'gone' }),
    ],
  }
}

async function seedFiltered(page: Page, data: unknown = filteredData()) {
  await page.addInitScript((stored) => {
    if (!sessionStorage.getItem('assignee-filter-seeded')) {
      localStorage.setItem('sprintlab:data', stored)
      sessionStorage.setItem('assignee-filter-seeded', '1')
    }
  }, JSON.stringify(data))
}

function assigneeFilter(page: Page) {
  return page.locator('#assignee-filter')
}

function boardLinks(page: Page) {
  return page.locator('.board').getByRole('link')
}

function queryOf(href: string | null) {
  return new URL(href ?? '', 'http://localhost').searchParams
}

test('the board and the list share a SprintLab assignee filter', { tag: '@smoke' }, async ({ page }) => {
  await seedFiltered(page)
  await page.goto('/projects/p1?sprint=all')

  await expect(assigneeFilter(page).locator('option:checked')).toHaveText('All assignees')
  await expect(boardLinks(page)).toHaveText(['Export data', 'Fix crash', 'Old work', 'Mystery'])
  await expect(page.locator('.filter-status')).toHaveCount(0)
  expect(searchParams(page).has('assignee')).toBe(false)

  await assigneeFilter(page).selectOption({ label: 'Jordan' })
  await expect(assigneeFilter(page)).toHaveValue('person:a1')
  expect(searchParams(page).get('sprint')).toBe('all')
  expect(searchParams(page).get('assignee')).toBe('id:a1')
  await expect(boardLinks(page)).toHaveText(['Export data'])
  await expect(page.locator('.card', { hasText: 'Export data' })).toContainText('SprintLab assignee: Jordan')
  await expect(page.locator('.filter-status')).toHaveText('Showing 1 of 4 items. Show all')

  const cardLink = page.locator('.board').getByRole('link', { name: 'Export data', exact: true })
  const cardQuery = queryOf(await cardLink.getAttribute('href'))
  expect(cardQuery.get('sprint')).toBe('all')
  expect(cardQuery.get('assignee')).toBe('id:a1')
  expect(cardQuery.has('view')).toBe(false)

  await cardLink.click()
  const back = page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Back to board', exact: true })
  const backQuery = queryOf(await back.getAttribute('href'))
  expect(backQuery.get('sprint')).toBe('all')
  expect(backQuery.get('assignee')).toBe('id:a1')
  await back.click()
  await expect(page.getByLabel('Show')).toHaveValue('all')
  await expect(assigneeFilter(page).locator('option:checked')).toHaveText('Jordan')
  await expect(boardLinks(page)).toHaveText(['Export data'])

  await page.reload()
  await expect(assigneeFilter(page).locator('option:checked')).toHaveText('Jordan')
  await expect(boardLinks(page)).toHaveText(['Export data'])
  expect(searchParams(page).get('assignee')).toBe('id:a1')

  await page.getByRole('group', { name: 'Work item view' }).getByRole('button', { name: 'List' }).click()
  const list = page.getByRole('list', { name: 'Work items' })
  await expect(list.getByRole('link')).toHaveText(['Export data'])
  await expect(row(page, 'Export data')).toContainText('SprintLab assignee: Jordan')
  const listQuery = queryOf(await row(page, 'Export data').getByRole('link').getAttribute('href'))
  expect(listQuery.get('view')).toBe('list')
  expect(listQuery.get('sprint')).toBe('all')
  expect(listQuery.get('assignee')).toBe('id:a1')

  await row(page, 'Export data').getByRole('link').click()
  const backToList = page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Back to list', exact: true })
  expect(queryOf(await backToList.getAttribute('href')).get('assignee')).toBe('id:a1')
  await backToList.click()
  await expect(assigneeFilter(page).locator('option:checked')).toHaveText('Jordan')
  await expect(page.getByLabel('Show')).toHaveValue('all')
  expect(searchParams(page).get('view')).toBe('list')

  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(assigneeFilter(page)).toBeFocused()
  await expect(page.getByLabel('Show')).toHaveValue('all')
  await expect(assigneeFilter(page)).toHaveValue('all')
  expect(searchParams(page).get('sprint')).toBe('all')
  expect(searchParams(page).has('assignee')).toBe(false)
  await expect(page.locator('.filter-status')).toHaveCount(0)
  await expect(list.getByRole('link')).toHaveText(['Export data', 'Fix crash', 'Old work', 'Mystery'])

  await assigneeFilter(page).selectOption({ label: 'Jordan' })
  await expect(page.getByLabel('Show')).toHaveValue('all')
  await expect(list.getByRole('link')).toHaveText(['Export data'])
  expect(searchParams(page).get('sprint')).toBe('all')
})

test('assignee URL values show one person, nobody, or everyone', async ({ page }) => {
  await seedFiltered(page)
  await page.goto('/projects/p1?sprint=all&view=list')

  await assigneeFilter(page).selectOption({ label: 'Riley' })
  await expect(page.getByText('No work items match this assignee filter.')).toBeVisible()
  await expect(page.getByText('No work items match these filters.')).toHaveCount(0)
  await expect(page.getByText('No work items match this sprint filter.')).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Work items' })).toHaveCount(0)

  await assigneeFilter(page).selectOption({ label: 'Sam' })
  await page.getByLabel('Show').selectOption({ label: 'Sprint 2 (Planned)' })
  await expect(page.getByText('No work items match these filters.')).toBeVisible()
  await expect(page.getByText('No work items match this assignee filter.')).toHaveCount(0)
  await expect(page.locator('.filter-status')).toContainText('Showing 0 of 4 items.')
  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(page.getByLabel('Show')).toBeFocused()
  await expect(page.getByLabel('Show')).toHaveValue('all')
  await expect(assigneeFilter(page)).toHaveValue('all')
  expect(searchParams(page).get('sprint')).toBe('all')
  expect(searchParams(page).has('assignee')).toBe(false)
  await expect(page.getByRole('list', { name: 'Work items' }).getByRole('link')).toHaveText([
    'Export data',
    'Fix crash',
    'Old work',
    'Mystery',
  ])

  await page.goto('/projects/p1?sprint=all&view=list&assignee=none')
  await expect(assigneeFilter(page)).toHaveValue('none')
  await expect(page.getByRole('list', { name: 'Work items' }).getByRole('link')).toHaveText(['Old work'])
  await expect(row(page, 'Old work')).not.toContainText('SprintLab assignee')
  await expect(page.getByText('No work items match this assignee filter.')).toHaveCount(0)

  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(assigneeFilter(page)).toBeFocused()
  await expect(assigneeFilter(page)).toHaveValue('all')
  await expect(page.getByLabel('Show')).toHaveValue('all')
  expect(searchParams(page).has('assignee')).toBe(false)
  await expect(row(page, 'Mystery')).toContainText('SprintLab assignee: Unknown assignee')
  await expect(row(page, 'Fix crash')).toContainText('SprintLab assignee: Sam')

  await page.goto('/projects/p1?sprint=all&assignee=a1')
  await expect(assigneeFilter(page).locator('option:checked')).toHaveText('Jordan')
  await expect(boardLinks(page)).toHaveText(['Export data'])
  expect(searchParams(page).get('assignee')).toBe('a1')

  await page.goto('/projects/p1?sprint=all&assignee=missing')
  await expect(assigneeFilter(page)).toHaveValue('all')
  await expect(boardLinks(page)).toHaveText(['Export data', 'Fix crash', 'Old work', 'Mystery'])
  await expect(page.locator('.filter-status')).toHaveCount(0)

  await page.goto(`/projects/p1?sprint=all&assignee=${encodeURIComponent('id:%')}`)
  await expect(assigneeFilter(page)).toHaveValue('all')
  await expect(boardLinks(page)).toHaveText(['Export data', 'Fix crash', 'Old work', 'Mystery'])
})

test('person ids none and id:none stay distinct from the unassigned filter', async ({ page }) => {
  await seedFiltered(page, filteredData({
    assignees: [
      { id: 'none', name: 'Literal none' },
      { id: 'id:none', name: 'Encoded none' },
    ],
    workItems: [
      workItem({ id: 'w-export', title: 'Export data', assigneeId: 'none' }),
      workItem({ id: 'w-crash', title: 'Fix crash', assigneeId: 'id:none' }),
      workItem({ id: 'w-old', title: 'Old work' }),
    ],
  }))
  await page.goto('/projects/p1?sprint=all')

  await expect(assigneeFilter(page).locator('option')).toHaveText([
    'All assignees',
    'No SprintLab assignee',
    'Literal none',
    'Encoded none',
  ])
  const optionValues = await assigneeFilter(page).locator('option').evaluateAll((options) =>
    options.map((option) => option.getAttribute('value')),
  )
  expect(optionValues).toEqual(['all', 'none', 'person:none', 'person:id:none'])

  await assigneeFilter(page).selectOption({ label: 'Literal none' })
  expect(searchParams(page).get('assignee')).toBe('id:none')
  await expect(boardLinks(page)).toHaveText(['Export data'])
  await page.reload()
  await expect(assigneeFilter(page).locator('option:checked')).toHaveText('Literal none')
  await expect(boardLinks(page)).toHaveText(['Export data'])

  await assigneeFilter(page).selectOption({ label: 'Encoded none' })
  const encoded = searchParams(page).get('assignee')
  expect(encoded).toBe('id:id%3Anone')
  expect(encoded).not.toBe('id:none')
  await expect(boardLinks(page)).toHaveText(['Fix crash'])
  await page.reload()
  await expect(assigneeFilter(page).locator('option:checked')).toHaveText('Encoded none')
  await expect(boardLinks(page)).toHaveText(['Fix crash'])

  await page.goto('/projects/p1?sprint=all&assignee=none')
  await expect(assigneeFilter(page)).toHaveValue('none')
  await expect(boardLinks(page)).toHaveText(['Old work'])

  await page.goto('/projects/p1?sprint=all&assignee=id:none')
  await expect(assigneeFilter(page).locator('option:checked')).toHaveText('Literal none')
  await expect(boardLinks(page)).toHaveText(['Export data'])
})

test('an id: URL that is not the encoded person id shows everyone', async ({ page }) => {
  await seedFiltered(page, filteredData({
    assignees: [{ id: 'id:none', name: 'Encoded none' }],
    workItems: [
      workItem({ id: 'w-crash', title: 'Fix crash', assigneeId: 'id:none' }),
      workItem({ id: 'w-old', title: 'Old work' }),
    ],
  }))
  await page.goto('/projects/p1?sprint=all&assignee=id:none')
  await expect(assigneeFilter(page)).toHaveValue('all')
  await expect(boardLinks(page)).toHaveText(['Fix crash', 'Old work'])
  await expect(page.locator('.filter-status')).toHaveCount(0)

  await assigneeFilter(page).selectOption({ label: 'Encoded none' })
  expect(searchParams(page).get('assignee')).toBe('id:id%3Anone')
  await expect(boardLinks(page)).toHaveText(['Fix crash'])
  await page.reload()
  await expect(assigneeFilter(page).locator('option:checked')).toHaveText('Encoded none')
  await expect(boardLinks(page)).toHaveText(['Fix crash'])
})

test('a new item hidden by the assignee filter clears that filter', { tag: '@smoke' }, async ({ page }) => {
  await seedFiltered(page)
  await page.goto('/projects/p1')
  await expect(boardLinks(page)).toHaveText(['Fix crash'])

  await assigneeFilter(page).selectOption({ label: 'Jordan' })
  await expect(boardLinks(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'New work item' }).click()
  const form = page.getByRole('form', { name: 'New work item' })
  await form.getByLabel('Title (required)').fill('New idea')
  await form.getByRole('button', { name: 'Create work item' }).click()

  await expect(page.getByLabel('Show')).toHaveValue('none')
  await expect(assigneeFilter(page)).toHaveValue('all')
  expect(searchParams(page).get('sprint')).toBe('none')
  expect(searchParams(page).has('assignee')).toBe(false)
  await expect(boardLinks(page)).toHaveText(['Export data', 'Old work', 'Mystery', 'New idea'])

  await page.getByLabel('Show').selectOption({ label: 'All items' })
  await assigneeFilter(page).selectOption({ label: 'Jordan' })
  await page.getByRole('button', { name: 'New work item' }).click()
  const assigned = page.getByRole('form', { name: 'New work item' })
  await assigned.getByLabel('Title (required)').fill('Jordan follow-up')
  await assigned.getByLabel('SprintLab assignee').selectOption({ label: 'Jordan' })
  await assigned.getByRole('button', { name: 'Create work item' }).click()

  await expect(page.getByLabel('Show')).toHaveValue('all')
  await expect(assigneeFilter(page).locator('option:checked')).toHaveText('Jordan')
  expect(searchParams(page).get('assignee')).toBe('id:a1')
  await expect(boardLinks(page)).toHaveText(['Export data', 'Jordan follow-up'])
  await expect(page.locator('.card', { hasText: 'Jordan follow-up' })).toContainText('SprintLab assignee: Jordan')

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sprintlab:data') ?? 'null'))
  expect(saved.workItems.find((item: { title: string }) => item.title === 'New idea').assigneeId).toBeNull()
  expect(saved.workItems.find((item: { title: string }) => item.title === 'New idea').sprintId).toBeNull()
  expect(saved.workItems.find((item: { title: string }) => item.title === 'Jordan follow-up').assigneeId).toBe('a1')
})

test('an assignee id that cannot be URL-encoded is written as units and is not a raw id', { tag: '@smoke' }, async ({ page }) => {
  const lone = '\uD800'
  await seedFiltered(page, filteredData({
    assignees: [
      { id: lone, name: 'Lone' },
      { id: 'units:d800', name: 'Units literal' },
    ],
    workItems: [
      workItem({ id: 'w-lone', title: 'Lone work', assigneeId: lone }),
      workItem({ id: 'w-units', title: 'Literal units', assigneeId: 'units:d800' }),
      workItem({ id: 'w-old', title: 'Old work' }),
    ],
  }))
  await page.goto('/projects/p1?sprint=all')

  const filter = page.getByLabel('Assignee', { exact: true })
  await expect(filter).toHaveAttribute('id', 'assignee-filter')
  await expect(filter).toHaveValue('all')
  await expect(page.getByLabel('SprintLab assignee')).toHaveCount(0)

  await page.getByRole('button', { name: 'New work item' }).click()
  const form = page.getByRole('form', { name: 'New work item' })
  await expect(form.getByLabel('SprintLab assignee')).toBeVisible()
  await expect(filter).toHaveAttribute('id', 'assignee-filter')
  await form.getByRole('button', { name: 'Cancel' }).click()
  await expect(form).toHaveCount(0)

  await filter.selectOption({ label: 'Lone' })
  expect(searchParams(page).get('assignee')).toBe('units:d800')
  expect(searchParams(page).get('sprint')).toBe('all')
  await expect(filter).toHaveValue(`person:${lone}`)
  await expect(boardLinks(page)).toHaveText(['Lone work'])
  await expect(page.locator('.card', { hasText: 'Lone work' })).toContainText('SprintLab assignee: Lone')

  const cardLink = page.locator('.board').getByRole('link', { name: 'Lone work', exact: true })
  expect(queryOf(await cardLink.getAttribute('href')).get('assignee')).toBe('units:d800')
  await cardLink.click()
  const back = page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Back to board', exact: true })
  expect(queryOf(await back.getAttribute('href')).get('assignee')).toBe('units:d800')
  await back.click()
  await expect(page.getByLabel('Assignee', { exact: true }).locator('option:checked')).toHaveText('Lone')
  await expect(boardLinks(page)).toHaveText(['Lone work'])

  await page.reload()
  await expect(page.getByLabel('Assignee', { exact: true }).locator('option:checked')).toHaveText('Lone')
  await expect(boardLinks(page)).toHaveText(['Lone work'])
  expect(searchParams(page).get('assignee')).toBe('units:d800')

  await page.getByRole('group', { name: 'Work item view' }).getByRole('button', { name: 'List' }).click()
  await expect(row(page, 'Lone work')).toContainText('SprintLab assignee: Lone')
  expect(queryOf(await row(page, 'Lone work').getByRole('link').getAttribute('href')).get('assignee')).toBe('units:d800')

  await page.getByLabel('Assignee', { exact: true }).selectOption({ label: 'Units literal' })
  expect(searchParams(page).get('assignee')).toBe('id:units%3Ad800')
  expect(searchParams(page).get('assignee')).not.toBe('units:d800')
  await expect(page.getByRole('list', { name: 'Work items' }).getByRole('link')).toHaveText(['Literal units'])
  await page.reload()
  await expect(page.getByLabel('Assignee', { exact: true }).locator('option:checked')).toHaveText('Units literal')
  await expect(page.getByRole('list', { name: 'Work items' }).getByRole('link')).toHaveText(['Literal units'])

  await page.goto('/projects/p1?sprint=all&assignee=units:d800')
  await expect(page.getByLabel('Assignee', { exact: true }).locator('option:checked')).toHaveText('Lone')
  await expect(boardLinks(page)).toHaveText(['Lone work'])
  await expect(page.locator('.card', { hasText: 'Literal units' })).toHaveCount(0)

  await page.goto(`/projects/p1?sprint=all&assignee=${encodeURIComponent('id:units%3Ad800')}`)
  await expect(page.getByLabel('Assignee', { exact: true }).locator('option:checked')).toHaveText('Units literal')
  await expect(boardLinks(page)).toHaveText(['Literal units'])

  await page.goto('/projects/p1?sprint=all&assignee=units:zz')
  await expect(page.getByLabel('Assignee', { exact: true })).toHaveValue('all')
  await expect(boardLinks(page)).toHaveText(['Lone work', 'Literal units', 'Old work'])
  await expect(page.locator('.filter-status')).toHaveCount(0)

  await page.goto('/projects/p1?sprint=all&assignee=units:')
  await expect(page.getByLabel('Assignee', { exact: true })).toHaveValue('all')
  await expect(boardLinks(page)).toHaveText(['Lone work', 'Literal units', 'Old work'])
  await expect(page.locator('.filter-status')).toHaveCount(0)
})
