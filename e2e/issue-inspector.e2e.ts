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

function openInspector(page: Page) {
  return page.locator('.issue-inspector:visible')
}

test('one issue inspector is open at a time and Previous and Next follow column order', { tag: '@smoke' }, async ({ page }) => {
  await openDemo(page)

  const dataSafety = 'Data safety: delete, export and import'
  const accessibility = 'Accessibility pass'
  const validation = 'Validation and error-state sweep'
  const dataCard = card(page, dataSafety)
  const accessCard = card(page, accessibility)
  const validationCard = card(page, validation)
  const dataToggle = dataCard.getByRole('button', { name: dataSafety, exact: true })
  const accessToggle = accessCard.getByRole('button', { name: accessibility, exact: true })
  const validationToggle = validationCard.getByRole('button', { name: validation, exact: true })

  await accessToggle.click()
  const inspector = openInspector(page)
  await expect(inspector).toHaveCount(1)
  await expect(inspector).toHaveAttribute('aria-labelledby', await accessToggle.getAttribute('aria-controls').then((id) => id?.replace('item-details-', 'issue-heading-')) ?? '')
  await expect(inspector.locator('.issue-inspector-title')).toBeFocused()
  await expect(inspector.locator('.issue-inspector-title')).toHaveText(accessibility)
  await expect(accessToggle).toHaveAttribute('aria-expanded', 'true')
  await expect(inspector.getByRole('button', { name: 'Previous', exact: true })).toBeEnabled()
  await expect(inspector.getByRole('button', { name: 'Next', exact: true })).toBeEnabled()

  await dataToggle.click()
  await expect(openInspector(page)).toHaveCount(1)
  await expect(dataToggle).toHaveAttribute('aria-expanded', 'true')
  await expect(accessToggle).toHaveAttribute('aria-expanded', 'false')
  await expect(accessCard.locator('.issue-inspector')).toBeHidden()
  await expect(openInspector(page).locator('.issue-inspector-title')).toBeFocused()
  await expect(openInspector(page).locator('.issue-inspector-title')).toHaveText(dataSafety)
  await expect(openInspector(page).getByRole('button', { name: 'Previous', exact: true })).toBeDisabled()
  await expect(openInspector(page).getByRole('button', { name: 'Next', exact: true })).toBeEnabled()

  await openInspector(page).getByRole('button', { name: 'Next', exact: true }).click()
  await expect(openInspector(page).locator('.issue-inspector-title')).toHaveText(accessibility)
  await expect(openInspector(page).locator('.issue-inspector-title')).toBeFocused()
  await expect(dataToggle).toHaveAttribute('aria-expanded', 'false')
  await expect(accessToggle).toHaveAttribute('aria-expanded', 'true')
  await expect(openInspector(page).getByRole('button', { name: 'Previous', exact: true })).toBeEnabled()
  await expect(openInspector(page).getByRole('button', { name: 'Next', exact: true })).toBeEnabled()

  await openInspector(page).getByRole('button', { name: 'Next', exact: true }).click()
  await expect(openInspector(page).locator('.issue-inspector-title')).toHaveText(validation)
  await expect(openInspector(page).locator('.issue-inspector-title')).toBeFocused()
  await expect(accessToggle).toHaveAttribute('aria-expanded', 'false')
  await expect(validationToggle).toHaveAttribute('aria-expanded', 'true')
  await expect(openInspector(page).getByRole('button', { name: 'Next', exact: true })).toBeDisabled()

  await openInspector(page).getByRole('button', { name: 'Previous', exact: true }).click()
  await expect(openInspector(page).locator('.issue-inspector-title')).toHaveText(accessibility)
  await expect(validationToggle).toHaveAttribute('aria-expanded', 'false')

  await page.keyboard.press('Escape')
  await expect(accessToggle).toBeFocused()
  await expect(accessToggle).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('.issue-inspector:visible')).toHaveCount(0)

  await dataToggle.click()
  await expect(openInspector(page).locator('.issue-inspector-title')).toBeFocused()
  await dataToggle.click()
  await expect(dataToggle).toBeFocused()
  await expect(dataToggle).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('.issue-inspector:visible')).toHaveCount(0)
})

test('Issue status in the inspector keeps the panel open and shows the move there', { tag: '@smoke' }, async ({ page }) => {
  await openDemo(page)

  const title = 'Data safety: delete, export and import'
  const itemCard = card(page, title)
  await itemCard.getByRole('button', { name: title, exact: true }).click()

  const inspector = openInspector(page)
  const issueStatus = inspector.getByLabel('Issue status')
  await issueStatus.selectOption('ready')

  await expect(inspector).toBeVisible()
  await expect(inspector.locator('.issue-inspector-title')).toHaveText(title)
  await expect(issueStatus).toBeFocused()
  await expect(issueStatus).toHaveValue('ready')
  await expect(itemCard.getByLabel(`Status of ${title}`)).toHaveValue('ready')
  await expect(itemCard.getByLabel(`Status of ${title}`)).not.toBeFocused()
  await expect(itemCard.locator('.card-actions .move-feedback')).toHaveCount(0)
  await expect(inspector.locator('.issue-inspector-header .move-feedback')).toHaveText('Moved to Ready.')
  await expect(page.locator('.work-section p[aria-live="polite"]')).toHaveText(`${title}. Moved to Ready.`)
  await expect(page.locator('.board-column[data-status="ready"]').getByRole('heading', { name: title, exact: true })).toBeVisible()
  await expect(itemCard.getByRole('button', { name: title, exact: true })).toHaveAttribute('aria-expanded', 'true')
  await expect(openInspector(page)).toHaveCount(1)
})

test('assigning the open issue to another sprint closes the inspector', async ({ page }) => {
  await openDemo(page)

  const title = 'Accessibility pass'
  const itemCard = card(page, title)
  await itemCard.getByRole('button', { name: title, exact: true }).click()
  await openInspector(page).getByLabel(`Sprint for ${title}`).selectOption({ label: 'Sprint 4 (Planned)' })

  await expect(page.getByLabel('Show')).toBeFocused()
  await expect(page.locator('.issue-inspector:visible')).toHaveCount(0)
  await expect(page.getByRole('button', { name: title, exact: true })).toHaveCount(0)

  await page.getByRole('button', { name: 'Show all' }).click()
  const listed = card(page, title)
  await expect(listed.getByText('Sprint: Sprint 4')).toBeVisible()
  await expect(listed.getByText('Details and sprint')).toBeVisible()
  await expect(listed.locator('.issue-inspector')).toHaveCount(0)
})

test('editing stays in the inspector from the card and the issue panel', async ({ page }) => {
  await openDemo(page)

  const title = 'Accessibility pass'
  const toggle = card(page, title).getByRole('button', { name: title, exact: true })
  const board = page.getByRole('region', { name: 'Board', exact: true })
  const filter = page.getByLabel('Show', { exact: true })
  const before = await board.locator('.board').evaluate((element) => element.getBoundingClientRect().top + (element.ownerDocument.defaultView?.scrollY ?? 0))

  await card(page, title).getByRole('button', { name: `Edit ${title}`, exact: true }).click()
  const inspector = openInspector(page)
  const form = inspector.getByRole('form', { name: `Edit ${title}`, exact: true })
  const input = form.getByLabel('Title (required)')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue(title)
  await expect(filter).toBeDisabled()
  const during = await board.locator('.board').evaluate((element) => element.getBoundingClientRect().top + (element.ownerDocument.defaultView?.scrollY ?? 0))
  expect(during).toBeCloseTo(before, 0)

  await input.fill('Discard this change')
  await input.press('Escape')
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(card(page, title).getByRole('button', { name: `Edit ${title}`, exact: true })).toBeFocused()
  await expect(filter).toBeEnabled()

  await toggle.click()
  await inspector.getByRole('button', { name: 'Edit issue', exact: true }).click()
  await expect(input).toHaveValue(title)
  await input.fill('Accessibility follow-up')
  await form.getByRole('button', { name: 'Save changes' }).click()
  await expect(inspector.locator('.issue-inspector-title')).toHaveText('Accessibility follow-up')
  await expect(inspector.getByRole('button', { name: 'Edit issue', exact: true })).toBeFocused()
})

test('the issue inspector sits on the right on a wide screen and on the bottom on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openDemo(page)
  await page.getByRole('button', { name: 'Data safety: delete, export and import', exact: true }).click()

  const inspector = openInspector(page)
  await expect(inspector).toHaveCSS('position', 'fixed')
  await expect(inspector).toHaveCSS('border-top-left-radius', '12px')
  await expect(inspector).toHaveCSS('border-bottom-left-radius', '12px')
  const wide = await inspector.boundingBox()
  expect(wide).not.toBeNull()
  expect(wide!.width).toBeCloseTo(480, 0)
  expect(wide!.x).toBeCloseTo(1280 - 16 - 480, 0)
  expect(wide!.y).toBeCloseTo(16, 0)
  await expect(inspector.locator('.issue-inspector-nav')).toHaveCSS('flex-wrap', 'nowrap')

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(inspector).toHaveCSS('position', 'fixed')
  await expect(inspector).toHaveCSS('width', '390px')
  await expect(inspector).toHaveCSS('border-top-left-radius', '12px')
  await expect(inspector).toHaveCSS('border-bottom-left-radius', '0px')
  await expect(inspector).toHaveCSS('border-bottom-right-radius', '0px')
  const narrow = await inspector.boundingBox()
  expect(narrow).not.toBeNull()
  expect(narrow!.x).toBeCloseTo(0, 0)
  expect(narrow!.width).toBeCloseTo(390, 0)
  expect(narrow!.y).toBeGreaterThan(844 * 0.2)
  expect(narrow!.height).toBeLessThanOrEqual(844 * 0.78 + 1)
  expect(narrow!.y + narrow!.height).toBeCloseTo(844, 0)
  await expect(inspector.locator('.issue-inspector-nav')).toHaveCSS('flex-wrap', 'wrap')
})

test('the inspector header shows a Jira issue key without the card prefix', async ({ page }) => {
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

  const imported = card(page, 'Fix brakes')
  await imported.getByRole('button', { name: 'Fix brakes', exact: true }).click()
  const importedInspector = openInspector(page)
  await expect(importedInspector.locator('.issue-inspector-header .item-meta')).toHaveText('BIKE-53')
  await expect(imported.getByText('Jira issue: BIKE-53', { exact: true })).toBeVisible()

  await importedInspector.getByRole('button', { name: 'Next', exact: true }).click()
  const localInspector = openInspector(page)
  await expect(localInspector.locator('.issue-inspector-title')).toHaveText('Local only')
  await expect(localInspector.locator('.issue-inspector-header .item-meta')).toHaveCount(0)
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

  await card(page, 'Accessibility pass').getByRole('link', { name: 'View issue Accessibility pass' }).click()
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
