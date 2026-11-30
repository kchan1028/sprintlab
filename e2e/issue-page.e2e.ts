import { expect, test, type Page } from '@playwright/test'

// @covers src/features/workItems/WorkItemPage.tsx
// @covers src/features/workItems/Board.tsx
// @covers src/features/workItems/WorkItemsSection.tsx
// @covers src/index.css
// @covers src/App.tsx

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

function storedData() {
  return {
    schemaVersion: 1,
    projects: [project('p1', 'Bike calculator'), project('p2', 'Other bike')],
    assignees: [{ id: 'a1', name: 'Sam' }],
    sprints: [{
      id: 's1',
      projectId: 'p1',
      name: 'Sprint 1',
      goal: 'Ship the issue page',
      startDate: '2026-11-01',
      endDate: '2026-11-07',
      state: 'active',
      review: '',
      retro: { wentWell: '', toImprove: '', actions: '' },
    }, {
      id: 's-done',
      projectId: 'p1',
      name: 'Sprint 0',
      goal: '',
      startDate: '2026-10-01',
      endDate: '2026-10-07',
      state: 'completed',
      review: '',
      retro: { wentWell: '', toImprove: '', actions: '' },
    }],
    workItems: [
      workItem({
        id: 'w-rich',
        type: 'bug',
        title: 'Fix brakes',
        description: 'The front pad is worn through.',
        priority: 'critical',
        acceptanceCriteria: ['Stops within one bike length', 'The lever feels firm'],
        status: 'in_progress',
        sprintId: 's1',
        assigneeId: 'a1',
        jiraIssueKey: 'BIKE-53',
        jiraAssignee: 'Alex',
        jiraComments: ['Check the pads before the ride.'],
      }),
      workItem({
        id: 'w-sparse',
        title: 'Loose bolt',
        priority: 'low',
        assigneeId: 'missing-person',
        status: 'backlog',
      }),
      workItem({
        id: 'w-local',
        title: 'Local only',
        status: 'ready',
        sprintId: 's1',
      }),
      workItem({
        id: 'w-closed',
        title: 'Closed story',
        status: 'done',
        sprintId: 's-done',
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
    if (!sessionStorage.getItem('issue-page-seeded')) {
      localStorage.setItem('sprintlab:data', stored)
      sessionStorage.setItem('issue-page-seeded', '1')
    }
  }, JSON.stringify(storedData()))
}

function card(page: Page, title: string) {
  return page.locator('.card').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
}

async function columnCount(page: Page) {
  const columns = await page.locator('.issue-page-layout').evaluate((element) => {
    const view = element.ownerDocument.defaultView
    if (!view) return ''
    return view.getComputedStyle(element).gridTemplateColumns
  })
  return columns.split(' ').filter(Boolean).length
}

test('the issue page lays work beside its details and stacks them on a phone', { tag: '@smoke' }, async ({ page }) => {
  await seed(page)
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/projects/p1')

  await card(page, 'Fix brakes').getByRole('link', { name: 'Fix brakes', exact: true }).click()
  await expect(page).toHaveURL(/\/projects\/p1\/issues\/w-rich$/)
  await expect(page).toHaveTitle('Fix brakes · SprintLab')
  const issue = page.locator('.issue-page')
  await expect(issue.getByRole('heading', { name: 'Fix brakes', exact: true })).toBeFocused()
  await expect(issue.locator('.issue-page-header .item-meta')).toHaveText('Bike calculator · BIKE-53')
  await expect(issue.locator('.issue-page-content > .item-description')).toHaveText('The front pad is worn through.')
  await expect(issue.locator('.item-criteria li')).toHaveText(['Stops within one bike length', 'The lever feels firm'])
  await expect(issue.locator('.issue-page-comments li')).toHaveText(['Check the pads before the ride.'])

  const details = issue.getByRole('complementary', { name: 'Issue details' })
  await expect(details.getByRole('definition')).toHaveText(['Bug', 'Critical', 'Sam', 'Alex'])
  await expect(issue.getByLabel('Sprint', { exact: true }).locator('option:checked')).toHaveText('Sprint 1 (Active)')
  const contentBox = await issue.locator('.issue-page-content').boundingBox()
  const detailsBox = await issue.locator('.issue-page-details').boundingBox()
  expect(contentBox).not.toBeNull()
  expect(detailsBox).not.toBeNull()
  expect(await columnCount(page)).toBe(2)
  expect(detailsBox!.x).toBeGreaterThan(contentBox!.x + contentBox!.width - 1)
  expect(Math.abs(detailsBox!.y - contentBox!.y)).toBeLessThan(2)

  await page.setViewportSize({ width: 390, height: 844 })
  const stackedContent = await issue.locator('.issue-page-content').boundingBox()
  const stackedDetails = await issue.locator('.issue-page-details').boundingBox()
  expect(stackedContent).not.toBeNull()
  expect(stackedDetails).not.toBeNull()
  expect(await columnCount(page)).toBe(1)
  expect(stackedDetails!.y).toBeGreaterThan(stackedContent!.y + stackedContent!.height - 1)
  expect(Math.abs(stackedDetails!.x - stackedContent!.x)).toBeLessThan(2)

  await issue.getByRole('link', { name: 'Back to board' }).click()
  await expect(page).toHaveURL(/\/projects\/p1$/)
  await expect(card(page, 'Fix brakes').getByRole('link', { name: 'Fix brakes', exact: true })).toBeVisible()
})

test('an issue with nothing filled in says what is missing', async ({ page }) => {
  await seed(page)
  await page.goto('/projects/p1/issues/w-sparse')

  const issue = page.locator('.issue-page')
  await expect(issue.getByRole('heading', { name: 'Loose bolt', exact: true })).toBeFocused()
  await expect(issue.locator('.issue-page-header .item-meta')).toHaveText('Bike calculator')
  await expect(issue.locator('.issue-page-content > .item-description')).toHaveText('No description yet.')
  await expect(issue.getByText('No acceptance criteria yet.', { exact: true })).toBeVisible()
  await expect(issue.getByRole('heading', { name: 'Jira comments' })).toHaveCount(0)
  await expect(issue.getByRole('complementary', { name: 'Issue details' }).getByRole('definition')).toHaveText([
    'Story',
    'Low',
    'Unknown assignee',
  ])
  await expect(issue.getByLabel('Sprint', { exact: true }).locator('option:checked')).toHaveText('No sprint')
})

test('editing an issue on its page can be cancelled, and a saved change stays after reload', async ({ page }) => {
  await seed(page)
  await page.goto('/projects/p1/issues/w-rich')

  const issue = page.locator('.issue-page')
  const status = issue.getByLabel('Status', { exact: true })
  await status.selectOption('done')
  await expect(issue.getByRole('status')).toHaveText('Moved to Done.')

  await issue.getByRole('button', { name: 'Edit issue', exact: true }).click()
  await expect(status).toBeDisabled()
  const title = issue.getByLabel('Title (required)')
  await title.fill('   ')
  await issue.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(issue.getByRole('form', { name: 'Edit issue', exact: true })).toBeVisible()
  await expect(issue.getByText('Title is required.', { exact: true })).toBeVisible()
  await expect(title).toBeFocused()

  await issue.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(issue.getByRole('heading', { name: 'Fix brakes', exact: true })).toBeVisible()
  await expect(issue.locator('.issue-page-content > .item-description')).toHaveText('The front pad is worn through.')
  await expect(issue.getByRole('button', { name: 'Edit issue', exact: true })).toBeFocused()
  await expect(status).toBeEnabled()
  await expect(status).toHaveValue('done')

  await issue.getByRole('button', { name: 'Edit issue', exact: true }).click()
  await issue.getByLabel('Description').fill('Pad replaced and the lever is firm.')
  await issue.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(issue.getByRole('status')).toHaveText('Changes saved.')
  await expect(issue.locator('.issue-page-content > .item-description')).toHaveText('Pad replaced and the lever is firm.')
  await expect(issue.getByRole('button', { name: 'Edit issue', exact: true })).toBeFocused()
  await expect(status).toBeEnabled()

  await page.reload()
  await expect(issue.getByRole('heading', { name: 'Fix brakes', exact: true })).toBeVisible()
  await expect(issue.locator('.issue-page-content > .item-description')).toHaveText('Pad replaced and the lever is firm.')
  await expect(issue.getByLabel('Status', { exact: true })).toHaveValue('done')
  await expect(issue.locator('.issue-page-comments li')).toHaveText(['Check the pads before the ride.'])
})

test('a missing issue sends the reader back to the board or the project list', async ({ page }) => {
  await seed(page)
  await page.goto('/projects/p1/issues/missing?sprint=none')

  await expect(page.getByRole('heading', { name: 'Issue not found', exact: true })).toBeFocused()
  await expect(page).toHaveTitle('Issue not found · SprintLab')
  const back = page.getByRole('link', { name: 'Back to board', exact: true })
  await expect(back).toHaveAttribute('href', '/projects/p1?sprint=none')
  await back.click()
  await expect(page.getByLabel('Show', { exact: true })).toHaveValue('none')

  await page.goto('/projects/p1/issues/w-other')
  await expect(page.getByRole('heading', { name: 'Issue not found', exact: true })).toBeFocused()
  await expect(page.getByRole('link', { name: 'Back to board', exact: true })).toHaveAttribute('href', '/projects/p1')

  await page.goto('/projects/nope/issues/w-rich')
  await expect(page.getByRole('heading', { name: 'Issue not found', exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'All projects', exact: true }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('heading', { name: 'Projects', exact: true })).toBeVisible()
})

test('editing on the issue page disables status and sprint until cancel or save', { tag: '@smoke' }, async ({ page }) => {
  await seed(page)
  await page.goto('/projects/p1')

  const title = 'Fix brakes'
  await card(page, title).getByRole('link', { name: title, exact: true }).click()
  await expect(page).toHaveURL(/\/projects\/p1\/issues\/w-rich$/)

  const issue = page.locator('.issue-page')
  const status = issue.getByLabel('Status', { exact: true })
  const sprint = issue.getByLabel('Sprint', { exact: true })
  await issue.getByRole('button', { name: 'Edit issue', exact: true }).click()
  const form = issue.getByRole('form', { name: 'Edit issue', exact: true })
  await expect(form).toBeVisible()
  await expect(status).toBeDisabled()
  await expect(sprint).toBeDisabled()
  await expect(issue.getByRole('button', { name: `Export ${title} as PDF` })).toBeVisible()

  await form.getByLabel('Title (required)').fill('Discard this change')
  await form.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(issue.getByRole('button', { name: 'Edit issue', exact: true })).toBeFocused()
  await expect(status).toBeEnabled()
  await expect(sprint).toBeEnabled()
  await expect(issue.getByRole('heading', { name: title, exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(page.getByRole('button', { name: 'New work item' })).toBeEnabled()
  await expect(page.getByLabel('Show', { exact: true })).toBeEnabled()
  await expect(card(page, title).locator('.card-status')).toHaveText('Status: In Progress')
  await expect(card(page, title).getByRole('link', { name: title, exact: true })).toBeEnabled()
  await expect(card(page, 'Local only').getByRole('link', { name: 'Local only', exact: true })).toBeEnabled()
})

test('the issue link keeps the all-items filter on the way back to the board', async ({ page }) => {
  await seed(page)
  await page.goto('/projects/p1?sprint=all')

  const itemCard = card(page, 'Fix brakes')
  await expect(itemCard.locator('.card-status')).toHaveText('Status: In Progress')
  await itemCard.getByRole('link', { name: 'Fix brakes', exact: true }).click()
  await expect(page).toHaveURL(/\/projects\/p1\/issues\/w-rich\?sprint=all/)
  const form = page.getByRole('form', { name: 'Edit issue', exact: true })
  await page.getByRole('button', { name: 'Edit issue', exact: true }).click()
  await expect(form).toBeVisible()
  await form.getByLabel('Title (required)').fill('Discard this change')
  await form.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit issue', exact: true })).toBeFocused()
  await expect(page.getByRole('heading', { name: 'Fix brakes', exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(page.getByLabel('Show', { exact: true })).toHaveValue('all')
  await expect(page.getByRole('button', { name: 'New work item' })).toBeEnabled()
  await expect(card(page, 'Fix brakes')).toBeVisible()
  await expect(card(page, 'Loose bolt')).toBeVisible()
})

test('a completed sprint stays on the issue as a disabled Sprint option until the item moves', async ({ page }) => {
  await seed(page)
  await page.goto('/projects/p1?sprint=s-done')

  const title = 'Closed story'
  await expect(card(page, title).getByText('Sprint: Sprint 0')).toBeVisible()
  await card(page, title).getByRole('link', { name: title, exact: true }).click()
  await expect(page).toHaveURL(/\/projects\/p1\/issues\/w-closed\?sprint=s-done$/)

  const sprint = page.getByLabel('Sprint', { exact: true })
  const completed = sprint.locator('option:checked')
  await expect(completed).toHaveText('Sprint 0 (Completed)')
  await expect(completed).toBeDisabled()
  await expect(sprint.locator('option', { hasText: 'Sprint 1 (Active)' })).toBeEnabled()

  await sprint.selectOption({ label: 'Sprint 1 (Active)' })
  await expect(sprint.locator('option:checked')).toHaveText('Sprint 1 (Active)')
  await expect(page.getByRole('alert')).toHaveCount(0)

  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(page).toHaveURL(/\/projects\/p1\?sprint=s-done$/)
  await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(0)
})
