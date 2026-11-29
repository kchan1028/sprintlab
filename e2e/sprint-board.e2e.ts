import { expect, test, type Page } from '@playwright/test'

// Source areas this spec covers, read by the agent-pipeline test map:
// @covers src/features/sprints/**
// @covers src/features/workItems/**
// @covers src/index.css

async function openDemo(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'add a demo project' }).click()
  await page.getByRole('link', { name: 'SprintLab (demo)' }).click()
}

test('during an active sprint, New sprint sits with upcoming work below the board', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('A small project and bug tracker for a solo developer.')).toBeVisible()
  await openDemo(page)
  await expect(page.getByText('A small project and bug tracker for a solo developer.')).toBeHidden()

  const current = page.getByRole('region', { name: 'Sprints', exact: true })
  const board = page.getByRole('region', { name: 'Board', exact: true })
  const upcoming = page.getByRole('region', { name: 'Upcoming sprints' })

  await expect(page.locator('.current-sprint > .visually-hidden > #sprints-heading')).toHaveText('Current sprint')
  await expect(current.getByRole('button', { name: 'New sprint' })).toHaveCount(0)
  const complete = current.getByRole('button', { name: 'Complete Sprint 3', exact: true })
  await expect(complete).toBeHidden()
  await current.getByText('Sprint actions', { exact: true }).click()
  await expect(complete).toBeVisible()
  await expect(complete).not.toHaveClass(/button-primary/)
  await current.getByText('Sprint actions', { exact: true }).click()
  await expect(page.getByRole('button', { name: 'New work item' })).toHaveClass(/button-primary/)
  await expect(upcoming.getByRole('heading', { name: 'Sprint 4 Planned' })).toBeVisible()

  const boardBox = await board.boundingBox()
  const newSprint = upcoming.getByRole('button', { name: 'New sprint' })
  const newSprintBox = await newSprint.boundingBox()
  expect(boardBox).not.toBeNull()
  expect(newSprintBox).not.toBeNull()
  expect(newSprintBox!.y).toBeGreaterThan(boardBox!.y + boardBox!.height - 1)

  await newSprint.click()
  await expect(upcoming.getByRole('heading', { name: 'New sprint', level: 3 })).toBeVisible()
  await expect(current.getByRole('heading', { name: 'New sprint', level: 3 })).toHaveCount(0)
  await upcoming.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(upcoming.getByRole('button', { name: 'New sprint' })).toBeFocused()
})

test('with no active sprint, New sprint stays under Current sprint', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByLabel('Name (required)').fill('Lane planning')
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByRole('link', { name: 'Lane planning' }).click()

  const current = page.getByRole('region', { name: 'Sprints', exact: true })
  await expect(page.locator('.current-sprint > .section-header > #sprints-heading')).toBeVisible()
  await expect(page.locator('.current-sprint > .visually-hidden')).toHaveCount(0)
  await expect(current.getByRole('button', { name: 'New sprint' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Upcoming sprints' })).toHaveCount(0)

  await current.getByRole('button', { name: 'New sprint' }).click()
  await expect(current.getByRole('heading', { name: 'New sprint', level: 3 })).toBeVisible()
  await page.getByLabel('Sprint goal (required)').fill('Ship the first slice')
  await page.getByRole('button', { name: 'Create sprint' }).click()

  const upcoming = page.getByRole('region', { name: 'Upcoming sprints' })
  await expect(upcoming.getByRole('heading', { name: 'Sprint 1 Planned' })).toBeVisible()
  await expect(upcoming.getByRole('button', { name: 'New sprint' })).toHaveCount(0)
  await expect(current.getByText('No active sprint. Start an upcoming sprint below, or create one.')).toBeVisible()

  await current.getByRole('button', { name: 'New sprint' }).click()
  await expect(current.getByRole('heading', { name: 'New sprint', level: 3 })).toBeVisible()
  await expect(upcoming.getByRole('heading', { name: 'New sprint', level: 3 })).toHaveCount(0)
  await current.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(current.getByRole('button', { name: 'New sprint' })).toBeFocused()
})

test('board cards lead with the title and count acceptance criteria only when present', { tag: '@smoke' }, async ({ page }) => {
  await openDemo(page)

  const counted = page.locator('.card').filter({ has: page.getByRole('heading', { name: 'Accessibility pass', exact: true }) })
  await expect(counted.locator('h4 + .card-topline .badge')).toHaveText('Story')
  await expect(counted.locator('.card-topline .priority')).toHaveText('High priority')
  await expect(counted.locator('.card-topline + .item-meta')).toHaveText('2 acceptance criteria')
  await expect(counted.locator('.card-actions select')).toBeVisible()
  await expect(counted.getByText('Sprint: Sprint 3')).toHaveCount(0)
  await expect(counted.getByRole('button', { name: 'Accessibility pass', exact: true })).toHaveAttribute('aria-expanded', 'false')
  await expect(counted.locator('label.visually-hidden')).toHaveText('Status of Accessibility pass')
  await expect(counted.getByLabel('Status of Accessibility pass')).toBeVisible()

  const help = page.locator('#sprint-filter-help')
  await expect(help).toHaveClass(/visually-hidden/)
  await expect(help).toHaveText('Status tracks progress. Sprint groups planned work. No sprint means product backlog.')
  await expect(page.getByLabel('Show')).toHaveAccessibleDescription(
    'Status tracks progress. Sprint groups planned work. No sprint means product backlog.',
  )

  await page.getByRole('button', { name: 'New work item' }).click()
  await page.getByLabel('Title (required)').fill('Plain idea')
  await page.getByRole('button', { name: 'Create work item' }).click()

  const plain = page.locator('.card').filter({ has: page.getByRole('heading', { name: 'Plain idea', exact: true }) })
  await expect(plain.locator('h4 + .card-topline .badge')).toHaveText('Story')
  await expect(plain.locator('.card-topline .priority')).toHaveText('Medium priority')
  await expect(plain.locator('.item-meta')).toHaveCount(0)
  await expect(plain.getByText('No sprint assigned')).toBeVisible()
  await expect(plain.getByText('0 acceptance criteria')).toHaveCount(0)
})

test('between 700px and 1200px, jump links lead to populated columns and empty lanes are omitted', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openDemo(page)

  await expect(page.locator('.appearance-control label')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Board columns' })).toBeHidden()
  await expect(page.locator('.board-column-empty')).toHaveCount(2)
  await expect(page.locator('.board-column[data-status="backlog"]')).toBeVisible()
  await expect(page.locator('.board-column[data-status="ready"]')).toBeVisible()
  await expect(page.locator('.board-column[data-status="backlog"]')).toContainText('No items')
  await expect(page.locator('.board-column[data-status="done"]')).toBeVisible()

  await page.setViewportSize({ width: 1024, height: 900 })
  const jumps = page.getByRole('navigation', { name: 'Board columns' })
  await expect(jumps).toBeVisible()
  await expect(jumps.getByRole('link', { name: 'In Progress (1)' })).toBeVisible()
  await expect(jumps.getByRole('link', { name: 'Review (1)' })).toBeVisible()
  await expect(jumps.getByRole('link', { name: 'Done (1)' })).toBeVisible()
  await expect(jumps.getByRole('link', { name: 'Backlog (0)' })).toBeHidden()
  await expect(jumps.getByRole('link', { name: 'Ready (0)' })).toBeHidden()
  await expect(page.locator('.board-column[data-status="backlog"]')).toBeHidden()
  await expect(page.locator('.board-column[data-status="ready"]')).toBeHidden()
  await expect(page.locator('.board-column[data-status="in_progress"]')).toBeVisible()
  await expect(page.locator('.board-column[data-status="review"]')).toBeVisible()
  await expect(page.locator('.board-column[data-status="done"]')).toBeVisible()
  await jumps.getByRole('link', { name: 'Review (1)' }).click()
  await expect(page.locator('#column-review')).toBeInViewport()

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('.appearance-control label')).toHaveCSS('width', '1px')
  await expect(page.locator('.appearance-control label')).toHaveCSS('height', '1px')
  await expect(page.getByLabel('Appearance')).toBeVisible()
})

test('an empty board keeps the Backlog prompt and hides the other lanes at 1200px and below', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByLabel('Name (required)').fill('Empty board')
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByRole('link', { name: 'Empty board' }).click()

  await expect(page.getByText('No work items yet. New items start in Backlog.')).toBeVisible()
  for (const status of ['backlog', 'ready', 'in_progress', 'review', 'done']) {
    const column = page.locator(`.board-column[data-status="${status}"]`)
    await expect(column).toBeVisible()
    await expect(column).toContainText('No items')
  }
  await expect(page.getByRole('navigation', { name: 'Board columns' })).toBeHidden()

  await page.setViewportSize({ width: 1024, height: 900 })
  await expect(page.locator('.board-column[data-status="backlog"]')).toBeVisible()
  await expect(page.locator('.board-column[data-status="backlog"]')).toContainText('No items')
  for (const status of ['ready', 'in_progress', 'review', 'done']) {
    await expect(page.locator(`.board-column[data-status="${status}"]`)).toBeHidden()
  }
  await expect(page.locator('.board-jump-links a')).toHaveCount(5)
  for (const name of ['Backlog (0)', 'Ready (0)', 'In Progress (0)', 'Review (0)', 'Done (0)']) {
    await expect(page.locator('.board-jump-links').getByRole('link', { name, includeHidden: true })).toBeHidden()
  }
})
