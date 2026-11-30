import { expect, test, type Page } from '@playwright/test'

// @covers src/features/workItems/Board.tsx
// @covers src/features/workItems/WorkItemPage.tsx
// @covers src/features/workItems/WorkItemsSection.tsx
// @covers src/index.css

const NOW = '2026-11-01T00:00:00.000Z'

async function openDemo(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'add a demo project' }).click()
  await page.getByRole('link', { name: 'SprintLab (demo)' }).click()
}

function card(page: Page, title: string) {
  return page.locator('.card').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
}

function issue(page: Page) {
  return page.locator('.issue-page')
}

async function openIssue(page: Page, title: string) {
  await card(page, title).getByRole('link', { name: title, exact: true }).click()
  await expect(issue(page).getByRole('heading', { name: title, exact: true })).toBeFocused()
}

test('a card opens one issue at a time from the title or the card body, and status stays plain text on the board', { tag: '@smoke' }, async ({ page }) => {
  await openDemo(page)

  const dataSafety = 'Data safety: delete, export and import'
  const accessibility = 'Accessibility pass'
  const validation = 'Validation and error-state sweep'
  const accessCard = card(page, accessibility)
  const accessLink = accessCard.getByRole('link', { name: accessibility, exact: true })
  const boardUrl = page.url()

  await expect(accessCard.locator('.card-status')).toHaveText('Status: Review')
  await expect(page).toHaveURL(boardUrl)
  await expect(issue(page)).toHaveCount(0)

  await accessLink.click()
  await expect(page).toHaveURL(/\/projects\/[^/]+\/issues\/[^/?]+$/)
  await expect(issue(page)).toHaveCount(1)
  await expect(issue(page).getByRole('heading', { name: accessibility, exact: true })).toBeFocused()
  await expect(issue(page).getByRole('button', { name: 'Edit issue', exact: true })).toBeVisible()
  await expect(issue(page).getByRole('button', { name: `Export ${accessibility} as PDF` })).toBeVisible()
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(page).toHaveURL(boardUrl)
  await expect(accessLink).toBeVisible()

  const badge = card(page, dataSafety).locator('.badge')
  const badgeBox = await badge.boundingBox()
  expect(badgeBox).not.toBeNull()
  await page.mouse.click(badgeBox!.x + badgeBox!.width / 2, badgeBox!.y + badgeBox!.height / 2)
  await expect(issue(page).getByRole('heading', { name: dataSafety, exact: true })).toBeFocused()
  await expect(issue(page).getByRole('heading', { name: accessibility, exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: 'Back to board' }).click()

  await openIssue(page, validation)
  await expect(issue(page).getByRole('heading', { name: validation, exact: true })).toBeFocused()
  await expect(issue(page).getByRole('heading', { name: dataSafety, exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(card(page, validation).getByRole('link', { name: validation, exact: true })).toBeVisible()
  await expect(issue(page)).toHaveCount(0)
})

test('Issue status on the page shows the move and leaves the board card without that feedback', { tag: '@smoke' }, async ({ page }) => {
  await openDemo(page)

  const title = 'Data safety: delete, export and import'
  await openIssue(page, title)
  const issueStatus = issue(page).getByLabel('Status', { exact: true })
  await issueStatus.selectOption({ label: 'Ready' })

  await expect(issue(page)).toBeVisible()
  await expect(issue(page).getByRole('heading', { name: title, exact: true })).toBeVisible()
  await expect(issueStatus).toHaveValue('ready')
  await expect(issue(page).getByRole('status')).toHaveText('Moved to Ready.')
  await expect(issue(page).getByRole('heading', { name: title, exact: true })).toBeFocused()
  await page.getByRole('link', { name: 'Back to board' }).click()
  const itemCard = card(page, title)
  await expect(itemCard.locator('.card-status')).toHaveText('Status: Ready')
  await expect(page.locator('.move-feedback')).toHaveCount(0)
  await expect(page.locator('.board-column[data-status="ready"]').getByRole('heading', { name: title, exact: true })).toBeVisible()
})

test('assigning the open issue to another sprint keeps the page and shows the new sprint on the board', async ({ page }) => {
  await openDemo(page)

  const title = 'Accessibility pass'
  await openIssue(page, title)
  await issue(page).getByLabel('Sprint', { exact: true }).selectOption({ label: 'Sprint 4 (Planned)' })
  await expect(issue(page).getByLabel('Sprint', { exact: true }).locator('option:checked')).toHaveText('Sprint 4 (Planned)')
  await expect(issue(page).getByRole('heading', { name: title, exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Show all' }).click()
  const listed = card(page, title)
  await expect(listed.getByText('Sprint: Sprint 4')).toBeVisible()
  await expect(listed.getByRole('link', { name: title, exact: true })).toBeVisible()
  await expect(listed.locator('.issue-inspector')).toHaveCount(0)
  await expect(listed.getByText('Details and sprint')).toHaveCount(0)
})

test('editing stays on the issue page and a saved title comes back to the board', async ({ page }) => {
  await openDemo(page)

  const title = 'Accessibility pass'
  await openIssue(page, title)
  await issue(page).getByRole('button', { name: 'Edit issue', exact: true }).click()
  const form = issue(page).getByRole('form', { name: 'Edit issue', exact: true })
  const input = form.getByLabel('Title (required)')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue(title)

  await input.fill('Discard this change')
  await form.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(issue(page).getByRole('heading', { name: title, exact: true })).toBeVisible()
  await expect(issue(page).getByRole('button', { name: 'Edit issue', exact: true })).toBeFocused()

  await issue(page).getByRole('button', { name: 'Edit issue', exact: true }).click()
  await expect(input).toHaveValue(title)
  await input.fill('Accessibility follow-up')
  await form.getByRole('button', { name: 'Save changes' }).click()
  await expect(issue(page).getByRole('heading', { name: 'Accessibility follow-up', exact: true })).toBeVisible()
  await expect(issue(page).getByRole('button', { name: 'Edit issue', exact: true })).toBeFocused()
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(card(page, 'Accessibility follow-up').getByRole('link', { name: 'Accessibility follow-up', exact: true })).toBeVisible()
})

test('the title link covers the card on a wide screen and on a phone, and the status text stays in the card', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openDemo(page)
  const title = 'Data safety: delete, export and import'
  const itemCard = card(page, title)
  const status = itemCard.locator('.card-status')

  async function topTag(locator: ReturnType<Page['locator']>) {
    await locator.scrollIntoViewIfNeeded()
    const box = await locator.boundingBox()
    expect(box).not.toBeNull()
    const viewport = page.viewportSize() ?? { width: 1280, height: 900 }
    const x = Math.min(Math.max(box!.x + Math.min(box!.width / 2, 8), 1), viewport.width - 1)
    const y = Math.min(Math.max(box!.y + Math.min(box!.height / 2, 12), 1), viewport.height - 1)
    return page.evaluate(`document.elementFromPoint(${x}, ${y})?.tagName ?? ''`)
  }

  await expect(status).toHaveText('Status: In Progress')
  expect(await topTag(itemCard.locator('.badge'))).toBe('A')
  const wide = await itemCard.boundingBox()
  const wideStatus = await status.boundingBox()
  expect(wide && wideStatus).toBeTruthy()
  expect(wide!.width).toBeGreaterThan(200)
  expect(wideStatus!.y).toBeGreaterThanOrEqual(wide!.y)

  await page.setViewportSize({ width: 390, height: 844 })
  expect(await topTag(itemCard.locator('.badge'))).toBe('A')
  await expect(status).toHaveText('Status: In Progress')
  const narrow = await itemCard.boundingBox()
  expect(narrow).not.toBeNull()
  expect(narrow!.width).toBeLessThanOrEqual(390)
})

test('the issue page header shows a Jira issue key without the card prefix', async ({ page }) => {
  const sprint = {
    id: 's-active',
    projectId: 'p1',
    name: 'Sprint 1',
    goal: 'Ship the inspector',
    startDate: '2026-11-01',
    endDate: '2026-11-07',
    state: 'active',
    review: '',
    retro: { wentWell: '', toImprove: '', actions: '' },
  }
  const workItem = (overrides: Record<string, unknown>) => ({
    id: 'w1',
    projectId: 'p1',
    type: 'story',
    title: 'Old brakes',
    description: '',
    priority: 'medium',
    acceptanceCriteria: [] as string[],
    status: 'backlog',
    sprintId: 's-active',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  })
  await page.addInitScript((stored) => {
    localStorage.setItem('sprintlab:data', stored)
  }, JSON.stringify({
    schemaVersion: 1,
    projects: [{ id: 'p1', name: 'Bike calculator', description: '', createdAt: NOW, updatedAt: NOW }],
    sprints: [sprint],
    workItems: [
      workItem({ id: 'w-jira', title: 'Fix brakes', status: 'in_progress', jiraIssueKey: 'BIKE-53' }),
      workItem({ id: 'w-local', title: 'Local only', status: 'review' }),
    ],
  }))
  await page.goto('/projects/p1')

  await openIssue(page, 'Fix brakes')
  await expect(issue(page).locator('.issue-page-header .item-meta')).toHaveText('Bike calculator · BIKE-53')
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(card(page, 'Fix brakes').getByText('Jira issue: BIKE-53', { exact: true })).toBeVisible()

  await openIssue(page, 'Local only')
  await expect(issue(page).getByRole('heading', { name: 'Local only', exact: true })).toBeVisible()
  await expect(issue(page).locator('.issue-page-header .item-meta')).toHaveText('Bike calculator')
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(card(page, 'Local only').getByText(/Jira issue:/)).toHaveCount(0)
})

test('the full issue page survives reload and returns to the same board filter', async ({ page }) => {
  await openDemo(page)
  const filter = page.getByLabel('Show', { exact: true })
  const sprintId = await filter.inputValue()
  await filter.selectOption('all')
  await page.waitForURL(/sprint=all/)
  await filter.selectOption(sprintId)
  await page.waitForURL((url) => url.searchParams.get('sprint') === sprintId)

  await card(page, 'Accessibility pass').getByRole('link', { name: 'Accessibility pass', exact: true }).click()
  await expect(page).toHaveURL(/\/projects\/[^/]+\/issues\/[^?]+/)
  await expect(page.getByRole('heading', { name: 'Accessibility pass', exact: true })).toBeFocused()
  await expect(page.getByRole('heading', { name: 'Acceptance criteria' })).toBeVisible()
  await page.reload()
  await page.getByLabel('Status', { exact: true }).selectOption('done')
  await expect(page.getByRole('status')).toHaveText('Moved to Done.')
  await page.getByRole('button', { name: 'Edit issue', exact: true }).click()
  await page.getByLabel('Title (required)').fill('Accessibility follow-up')
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Accessibility follow-up', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Edit issue', exact: true })).toBeFocused()
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(filter).toHaveValue(sprintId)
  await expect(page.getByRole('region', { name: /^Done/ }).getByRole('heading', { name: 'Accessibility follow-up' })).toBeVisible()
})
