import { expect, test, type Page } from '@playwright/test'

// Source areas this spec covers, read by the agent-pipeline test map:
// @covers src/features/sprints/**
// @covers src/features/projects/ProjectPage.tsx
// @covers src/features/workItems/**
// @covers src/App.tsx
// @covers src/index.css

async function openDemo(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'add a demo project' }).click()
  await page.getByRole('link', { name: 'SprintLab (demo)' }).click()
}

test('during an active sprint, Board and Sprints open separately, with new sprints next to upcoming work', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('A small project and bug tracker for a solo developer.')).toBeVisible()
  await openDemo(page)
  await expect(page.getByText('A small project and bug tracker for a solo developer.')).toBeHidden()

  const board = page.getByRole('region', { name: 'Board', exact: true })
  const current = page.getByRole('region', { name: 'Sprints', exact: true })
  const nav = page.getByRole('navigation', { name: 'Project', exact: true })
  await expect(board).toBeVisible()
  await expect(current).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'New work item' })).toHaveClass(/button-primary/)
  await expect(nav.getByRole('link', { name: 'Board' })).toHaveAttribute('aria-current', 'page')
  await nav.getByRole('link', { name: 'Sprints' }).click()
  await expect(page).toHaveURL(/\/sprints$/)
  await expect(nav.getByRole('link', { name: 'Sprints' })).toHaveAttribute('aria-current', 'page')
  await expect(board).toHaveCount(0)
  await page.reload()
  await expect(current).toBeVisible()
  const upcoming = page.getByRole('region', { name: 'Upcoming sprints' })

  await expect(page.locator('.current-sprint > .visually-hidden > #sprints-heading')).toHaveText('Current sprint')
  await expect(current.getByRole('button', { name: 'New sprint' })).toHaveCount(0)
  const complete = current.getByRole('button', { name: 'Complete Sprint 3', exact: true })
  await expect(complete).toBeHidden()
  await current.getByText('Sprint actions', { exact: true }).click()
  await expect(complete).toBeVisible()
  await expect(complete).not.toHaveClass(/button-primary/)
  await current.getByText('Sprint actions', { exact: true }).click()
  await expect(upcoming.getByRole('heading', { name: 'Sprint 4 Planned' })).toBeVisible()

  const currentBox = await current.boundingBox()
  const newSprint = upcoming.getByRole('button', { name: 'New sprint' })
  const newSprintBox = await newSprint.boundingBox()
  expect(currentBox).not.toBeNull()
  expect(newSprintBox).not.toBeNull()
  expect(newSprintBox!.y).toBeGreaterThan(currentBox!.y + currentBox!.height - 1)

  await newSprint.click()
  await expect(upcoming.getByRole('heading', { name: 'New sprint', level: 3 })).toBeVisible()
  await expect(current.getByRole('heading', { name: 'New sprint', level: 3 })).toHaveCount(0)
  await upcoming.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(upcoming.getByRole('button', { name: 'New sprint' })).toBeFocused()
  await page.getByRole('link', { name: 'View sprint board', exact: true }).click()
  await expect(board).toBeVisible()
  await expect(current).toHaveCount(0)
  await expect(page.getByLabel('Show').locator('option:checked')).toHaveText('Sprint 3 (Active)')
})

test('opening a project focuses its name, and Sprints keeps board-only settings off that page', { tag: '@smoke' }, async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'add a demo project' }).click()
  await page.getByRole('link', { name: 'SprintLab (demo)' }).click()

  const projectHeading = page.getByRole('heading', { level: 2, name: 'SprintLab (demo)', exact: true })
  const nav = page.getByRole('navigation', { name: 'Project', exact: true })
  await expect(projectHeading).toBeFocused()
  await expect(page).toHaveTitle('Board · SprintLab (demo) · SprintLab')
  await expect(page.getByRole('region', { name: 'Project settings' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Delete project' })).toBeVisible()
  await expect(nav.getByRole('link', { name: 'Board' })).toHaveCSS('font-weight', '600')
  for (const name of ['Board', 'Sprints']) {
    const box = await nav.getByRole('link', { name }).boundingBox()
    expect(box?.height, `${name} link`).toBeGreaterThanOrEqual(44)
  }

  await nav.getByRole('link', { name: 'Sprints' }).click()
  await expect(projectHeading).toBeFocused()
  await expect(page).toHaveTitle('Sprints · SprintLab (demo) · SprintLab')
  await expect(nav.getByRole('link', { name: 'Sprints' })).toHaveCSS('font-weight', '600')
  await expect(page.getByRole('region', { name: 'Project settings' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Delete project' })).toHaveCount(0)
  const sprintLink = page.getByRole('link', { name: 'View sprint board', exact: true })
  const sprintBox = await sprintLink.boundingBox()
  expect(sprintBox?.height).toBeGreaterThanOrEqual(44)

  await page.goto(page.url())
  await expect(projectHeading).toBeFocused()
  await expect(page).toHaveTitle('Sprints · SprintLab (demo) · SprintLab')
  await expect(page.getByRole('region', { name: 'Board', exact: true })).toHaveCount(0)
})

test('with no active sprint, New sprint stays under Current sprint', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByLabel('Name (required)').fill('Lane planning')
  await page.getByRole('button', { name: 'Create project' }).click()
  await page.getByRole('link', { name: 'Lane planning' }).click()
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()

  const current = page.getByRole('region', { name: 'Sprints', exact: true })
  await expect(page.locator('.current-sprint > .section-header > #sprints-heading')).toBeVisible()
  await expect(page.locator('.current-sprint > .visually-hidden')).toHaveCount(0)
  await expect(current.getByRole('button', { name: 'New sprint' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'View sprint board' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Upcoming sprints' })).toHaveCount(0)

  await current.getByRole('button', { name: 'New sprint' }).click()
  await expect(current.getByRole('heading', { name: 'New sprint', level: 3 })).toBeVisible()
  await page.getByLabel('Sprint goal (required)').fill('Ship the first slice')
  await page.getByRole('button', { name: 'Create sprint' }).click()

  const upcoming = page.getByRole('region', { name: 'Upcoming sprints' })
  await expect(upcoming.getByRole('heading', { name: 'Sprint 1 Planned' })).toBeVisible()
  await expect(upcoming.getByRole('button', { name: 'New sprint' })).toHaveCount(0)
  await expect(current.getByText('No active sprint. Start an upcoming sprint below, or create one.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'View sprint board' })).toHaveCount(0)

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

test('an active sprint card opens its reading view from the title', { tag: '@smoke' }, async ({ page }) => {
  await openDemo(page)

  const card = page.locator('.card').filter({ has: page.getByRole('heading', { name: 'Accessibility pass', exact: true }) })
  const toggle = card.getByRole('button', { name: 'Accessibility pass', exact: true })
  const reading = card.locator('.item-reading')

  await expect(card.getByText('Details and sprint')).toHaveCount(0)
  await expect(card.getByText('Sprint: Sprint 3')).toHaveCount(0)
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(reading).toBeHidden()
  await expect(toggle.locator('span')).toHaveCSS('-webkit-line-clamp', '3')
  await expect(card.getByRole('button', { name: 'Export Accessibility pass as PDF' })).toBeVisible()

  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(reading).toBeVisible()
  await expect(reading).toHaveAttribute('id', await toggle.getAttribute('aria-controls') ?? '')
  await expect(reading.locator('h5', { hasText: 'Description' })).toHaveCount(0)
  await expect(reading.getByRole('heading', { name: 'Acceptance criteria' })).toBeVisible()
  await expect(reading.getByText('Focus returns after every form')).toBeVisible()
  await expect(reading.getByText('axe finds no violations')).toBeVisible()
  await expect(reading.getByText('No acceptance criteria yet.')).toHaveCount(0)
  await expect(reading.getByLabel('Sprint for Accessibility pass').locator('option:checked')).toHaveText('Sprint 3 (Active)')
  await expect(toggle.locator('span')).toHaveCSS('-webkit-line-clamp', 'none')
  const criteriaBox = await reading.locator('.item-criteria').boundingBox()
  const sprintBox = await reading.getByLabel('Sprint for Accessibility pass').boundingBox()
  expect(criteriaBox).not.toBeNull()
  expect(sprintBox).not.toBeNull()
  expect(criteriaBox!.y).toBeLessThan(sprintBox!.y)

  const other = page.locator('.card').filter({ has: page.getByRole('heading', { name: 'Data safety: delete, export and import', exact: true }) })
  await expect(other.getByRole('button', { name: 'Data safety: delete, export and import', exact: true })).toHaveAttribute('aria-expanded', 'false')

  await reading.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(toggle).toBeFocused()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(reading).toBeHidden()
  await expect(card.getByText('Focus returns after every form')).toBeHidden()

  await card.getByRole('button', { name: 'Edit Accessibility pass' }).click()
  await page.getByLabel('Description').fill('Keyboard notes for the pass')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await toggle.click()
  await expect(reading.locator('h5').nth(0)).toHaveText('Description')
  await expect(reading.locator('h5').nth(1)).toHaveText('Acceptance criteria')
  await expect(reading.locator('p.item-description')).toHaveText('Keyboard notes for the pass')
})

test('moving a card in the active sprint announces the new status and returns to that sprint', { tag: '@smoke' }, async ({ page }) => {
  await openDemo(page)

  const title = 'Data safety: delete, export and import'
  const status = page.getByLabel(`Status of ${title}`)
  const live = page.locator('.work-section p[aria-live="polite"]')
  const progress = page.getByRole('progressbar', { name: 'Sprint work for Sprint 3' })

  await status.selectOption('ready')
  await expect(status).toBeFocused()
  await expect(status).toHaveValue('ready')
  await expect(page.locator('.move-feedback')).toHaveCount(1)
  await expect(page.locator('.move-feedback')).toHaveText('Moved to Ready.')
  await expect(live).toHaveText(`${title}. Moved to Ready.`)
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  await expect(progress).toHaveAttribute('value', '1')
  await page.getByRole('link', { name: 'Board', exact: true }).click()

  await status.selectOption('done')
  await expect(status).toBeFocused()
  await expect(status).toHaveValue('done')
  await expect(page.locator('.move-feedback')).toHaveText('Moved to Done. 2 of 3 items done.')
  await expect(live).toHaveText(`${title}. Moved to Done. 2 of 3 items done.`)
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  await expect(progress).toHaveAttribute('aria-valuetext', '2 of 3 items done')
  await page.getByRole('link', { name: 'Board', exact: true }).click()

  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(page.getByLabel('Show')).toBeFocused()
  await expect(page.getByLabel('Show')).toHaveValue('all')
  await expect(page).toHaveURL(/sprint=all/)
  await expect(page.locator('.move-feedback')).toHaveCount(0)
  await expect(live).toHaveText('')
  await expect(page.locator('.board-jump-links')).toHaveAttribute('data-active-sprint', 'false')
  const listed = page.locator('.card').filter({ has: page.getByRole('heading', { name: 'Accessibility pass', exact: true }) })
  await expect(listed.getByRole('button', { name: 'Accessibility pass', exact: true })).toHaveCount(0)
  await expect(listed.getByText('Sprint: Sprint 3')).toBeVisible()
  await expect(listed.getByText('Details and sprint')).toBeVisible()

  await status.selectOption('review')
  await expect(page.locator('.move-feedback')).toHaveCount(0)
  await expect(live).toHaveText('')

  await page.getByRole('button', { name: 'Back to Sprint 3' }).click()
  await expect(page.getByLabel('Show')).toBeFocused()
  await expect(page.getByLabel('Show').locator('option:checked')).toHaveText('Sprint 3 (Active)')
  await expect(page.getByRole('button', { name: 'Back to Sprint 3' })).toHaveCount(0)
  await expect(page.locator('.board-jump-links')).toHaveAttribute('data-active-sprint', 'true')
  await expect(page.locator('.move-feedback')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Accessibility pass', exact: true })).toHaveAttribute('aria-expanded', 'false')
})

test('active sprint actions stay closed until opened, and the complete form hides them', async ({ page }) => {
  await openDemo(page)

  const current = page.getByRole('region', { name: 'Sprints', exact: true })
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  const actions = current.locator('details.sprint-actions')
  const complete = current.getByRole('button', { name: 'Complete Sprint 3', exact: true })
  const notes = current.getByRole('button', { name: 'Add review and retro for Sprint 3' })
  await expect(actions).toHaveCount(1)
  await expect(complete).toBeHidden()
  await expect(notes).toBeHidden()

  const upcoming = page.getByRole('region', { name: 'Upcoming sprints' })
  await expect(upcoming.locator('details.sprint-actions')).toHaveCount(0)
  const start = upcoming.getByRole('button', { name: 'Start Sprint 4' })
  await expect(start).toBeVisible()
  await expect(start).toBeDisabled()

  await current.getByText('Sprint actions', { exact: true }).click()
  await expect(complete).toBeVisible()
  await expect(notes).toBeVisible()
  await complete.click()
  await expect(actions).toBeHidden()
  await expect(page.getByRole('form', { name: 'Complete Sprint 3?' })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(complete).toBeFocused()
  await expect(actions).toHaveAttribute('open', '')
  await expect(notes).toBeVisible()
})

test('a planned sprint start button shows Start, and that word is in its accessible name', { tag: '@smoke' }, async ({ page }) => {
  await openDemo(page)
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  const start = page.getByRole('region', { name: 'Upcoming sprints' }).getByRole('button', { name: 'Start Sprint 4' })
  await expect(start).toBeVisible()
  await expect(start).toHaveText('Start')
  await expect(start).toHaveAccessibleName('Start Sprint 4')
})

test('a narrow active sprint sticks board links and shows the breakdown on Sprints', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDemo(page)

  const jumps = page.getByRole('navigation', { name: 'Board columns' })
  await expect(jumps).toHaveAttribute('data-active-sprint', 'true')
  await expect(jumps).toHaveCSS('position', 'sticky')
  await expect(jumps).toHaveCSS('top', '0px')
  await expect(jumps).toHaveCSS('flex-wrap', 'nowrap')
  await expect(page.locator('.current-sprint .status-breakdown')).toHaveCount(0)
  await expect(page.locator('#column-review')).toHaveCSS('scroll-margin-top', '64px')

  await page.setViewportSize({ width: 1024, height: 900 })
  await expect(jumps).toHaveAttribute('data-active-sprint', 'true')
  await expect(jumps).toHaveCSS('position', 'static')
  await expect(jumps).toHaveCSS('flex-wrap', 'wrap')
  await expect(page.locator('.current-sprint .status-breakdown')).toHaveCount(0)
  await expect(page.locator('#column-review')).toHaveCSS('scroll-margin-top', '0px')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(jumps).toHaveAttribute('data-active-sprint', 'false')
  await expect(jumps).toHaveCSS('position', 'static')
  await expect(page.locator('#column-review')).toHaveCSS('scroll-margin-top', '0px')
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  await expect(page.locator('.current-sprint .status-breakdown')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Board columns' })).toHaveCount(0)
  await page.getByLabel('Appearance').selectOption('dark')
  await page.setViewportSize({ width: 320, height: 844 })
  expect(await page.evaluate('document.documentElement.scrollWidth > window.innerWidth')).toBe(false)
  const sprintLink = page.getByRole('link', { name: 'View sprint board' })
  await sprintLink.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Board', exact: true })).toBeVisible()
  await expect(page.getByLabel('Show').locator('option:checked')).toHaveText('Sprint 3 (Active)')
})
