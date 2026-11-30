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

function boardRow() {
  return `(() => {
    const board = document.querySelector('.board')
    const columns = [...board.querySelectorAll('.board-column')].filter((el) => getComputedStyle(el).display !== 'none')
    const tops = new Set(columns.map((el) => Math.round(el.getBoundingClientRect().top)))
    return {
      oneRow: tops.size === 1,
      scrolls: board.scrollWidth > board.clientWidth,
      pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
      visible: columns.length,
    }
  })()`
}

function columnFitsInBoard(status: string) {
  return `(() => {
    const board = document.querySelector('.board').getBoundingClientRect()
    const column = document.querySelector(${JSON.stringify(`.board-column[data-status="${status}"]`)}).getBoundingClientRect()
    return column.left >= board.left - 1 && column.right <= board.right + 1
  })()`
}

/** Shell width for the board page (no max-width) versus every other page (80rem). */
function appShell() {
  return `(() => {
    const el = document.querySelector('main.app')
    const box = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    const root = parseFloat(getComputedStyle(document.documentElement).fontSize)
    const board = el.querySelector('.board')?.getBoundingClientRect()
    const padLeft = parseFloat(style.paddingLeft)
    const padRight = parseFloat(style.paddingRight)
    return {
      x: box.x,
      width: box.width,
      maxWidth: style.maxWidth,
      cap: 80 * root,
      clientWidth: document.documentElement.clientWidth,
      pageOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      boardLeft: board ? board.left : null,
      boardWidth: board ? board.width : null,
      contentLeft: box.left + padLeft,
      contentWidth: box.width - padLeft - padRight,
    }
  })()`
}

type AppShell = {
  x: number
  width: number
  maxWidth: string
  cap: number
  clientWidth: number
  pageOverflow: boolean
  boardLeft: number | null
  boardWidth: number | null
  contentLeft: number
  contentWidth: number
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
  await expect(counted.locator('.card-status')).toHaveText('Status: Review')
  await expect(counted.getByText('Sprint: Sprint 3')).toHaveCount(0)
  await expect(counted.getByRole('link', { name: 'Accessibility pass', exact: true })).toBeVisible()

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
  await expect(plain.locator('.card-status')).toHaveText('Status: Backlog')
  await expect(plain.locator('.item-meta')).toHaveCount(1)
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

test('an active sprint card opens its issue page from the title', { tag: '@smoke' }, async ({ page }) => {
  await openDemo(page)

  const card = page.locator('.card').filter({ has: page.getByRole('heading', { name: 'Accessibility pass', exact: true }) })
  const titleLink = card.getByRole('link', { name: 'Accessibility pass', exact: true })

  await expect(card.getByText('Details and sprint')).toHaveCount(0)
  await expect(card.getByText('Sprint: Sprint 3')).toHaveCount(0)
  await expect(card.getByRole('button', { name: 'Export Accessibility pass as PDF' })).toHaveCount(0)
  await expect(titleLink).toBeVisible()

  await titleLink.click()
  const issue = page.locator('.issue-page')
  await expect(issue.getByRole('heading', { name: 'Accessibility pass', exact: true })).toBeFocused()
  await expect(issue.getByRole('heading', { name: 'Acceptance criteria' })).toBeVisible()
  await expect(issue.getByText('Focus returns after every form')).toBeVisible()
  await expect(issue.getByText('axe finds no violations')).toBeVisible()
  await expect(issue.getByText('No acceptance criteria yet.')).toHaveCount(0)
  await expect(issue.getByLabel('Sprint', { exact: true }).locator('option:checked')).toHaveText('Sprint 3 (Active)')
  await expect(issue.getByRole('button', { name: 'Export Accessibility pass as PDF' })).toBeVisible()
  const criteriaBox = await issue.locator('.item-criteria').boundingBox()
  const sprintBox = await issue.getByLabel('Sprint', { exact: true }).boundingBox()
  expect(criteriaBox).not.toBeNull()
  expect(sprintBox).not.toBeNull()
  expect(criteriaBox!.y).toBeLessThan(sprintBox!.y)

  await page.getByRole('link', { name: 'Back to board' }).click()
  const other = page.locator('.card').filter({ has: page.getByRole('heading', { name: 'Data safety: delete, export and import', exact: true }) })
  await expect(other.getByRole('link', { name: 'Data safety: delete, export and import', exact: true })).toBeVisible()
  await expect(card.getByText('Focus returns after every form')).toHaveCount(0)

  await titleLink.click()
  await issue.getByRole('button', { name: 'Edit issue', exact: true }).click()
  await page.getByLabel('Description').fill('Keyboard notes for the pass')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(issue.getByRole('heading', { name: 'Description', level: 3 })).toBeVisible()
  await expect(issue.getByRole('heading', { name: 'Acceptance criteria', level: 3 })).toBeVisible()
  await expect(issue.locator('.issue-page-content > p.item-description')).toHaveText('Keyboard notes for the pass')
})

test('moving a card in the active sprint announces the new status and returns to that sprint', { tag: '@smoke' }, async ({ page }) => {
  await openDemo(page)

  const title = 'Data safety: delete, export and import'
  const progress = page.getByRole('progressbar', { name: 'Sprint work for Sprint 3' })

  async function moveTo(label: string) {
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

  await moveTo('Ready')
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  await expect(progress).toHaveAttribute('value', '1')
  await page.getByRole('link', { name: 'Board', exact: true }).click()

  await moveTo('Done')
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  await expect(progress).toHaveAttribute('aria-valuetext', '2 of 3 items done')
  await page.getByRole('link', { name: 'Board', exact: true }).click()

  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(page.getByLabel('Show')).toBeFocused()
  await expect(page.getByLabel('Show')).toHaveValue('all')
  await expect(page).toHaveURL(/sprint=all/)
  await expect(page.locator('.move-feedback')).toHaveCount(0)
  await expect(page.locator('.board-jump-links')).toHaveAttribute('data-active-sprint', 'false')
  const listed = page.locator('.card').filter({ has: page.getByRole('heading', { name: 'Accessibility pass', exact: true }) })
  await expect(listed.getByRole('button', { name: 'Accessibility pass', exact: true })).toHaveCount(0)
  await expect(listed.getByRole('link', { name: 'Accessibility pass', exact: true })).toBeVisible()
  await expect(listed.getByText('Sprint: Sprint 3')).toBeVisible()
  await expect(listed.locator('.card-status')).toHaveText('Status: Review')
  await expect(listed.getByText('Details and sprint')).toHaveCount(0)

  await moveTo('Review')
  await expect(page).toHaveURL(/sprint=all/)
  await expect(page.locator('.move-feedback')).toHaveCount(0)

  await page.getByRole('button', { name: 'Back to Sprint 3' }).click()
  await expect(page.getByLabel('Show')).toBeFocused()
  await expect(page.getByLabel('Show').locator('option:checked')).toHaveText('Sprint 3 (Active)')
  await expect(page.getByRole('button', { name: 'Back to Sprint 3' })).toHaveCount(0)
  await expect(page.locator('.board-jump-links')).toHaveAttribute('data-active-sprint', 'true')
  await expect(page.locator('.move-feedback')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Accessibility pass', exact: true })).toBeVisible()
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

test('on a phone, board columns stay in one row and scroll sideways', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDemo(page)

  const board = page.locator('.board')
  await expect(board).toHaveCSS('display', 'flex')
  await expect(board).toHaveCSS('flex-wrap', 'nowrap')
  await expect(board).toHaveCSS('overflow-x', 'auto')
  await expect(board).toHaveCSS('overscroll-behavior-x', 'contain')
  // Chromium omits the default proximity strictness, so `inline proximity` computes as `inline`.
  await expect(board).toHaveCSS('scroll-snap-type', 'inline')
  await expect(board).toHaveAttribute('tabindex', '0')
  await expect(board).not.toHaveAttribute('role')
  await expect(page.locator('.board-jump-links')).toHaveAttribute('data-overflows', 'true')
  await expect(page.getByRole('region', { name: 'Board', exact: true })).toHaveCount(1)
  expect(await page.evaluate(boardRow())).toEqual({ oneRow: true, scrolls: true, pageOverflow: false, visible: 3 })
  expect(await page.evaluate(columnFitsInBoard('done'))).toBe(false)

  await page.getByRole('navigation', { name: 'Board columns' }).getByRole('link', { name: 'Done (1)' }).click()
  await expect(page.locator('#column-done')).toBeInViewport()
  await expect(page.locator('#column-done')).toBeFocused()
  expect(await page.evaluate(columnFitsInBoard('done'))).toBe(true)
  expect(await page.evaluate(boardRow())).toEqual({ oneRow: true, scrolls: true, pageOverflow: false, visible: 3 })
})

test('below 1200px, five populated columns stay in one scrolling row', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 })
  await openDemo(page)
  await page.getByRole('button', { name: 'Show all' }).click()
  const jumps = page.getByRole('navigation', { name: 'Board columns' })
  await expect(jumps.getByRole('link', { name: 'Backlog (2)' })).toBeVisible()
  await expect(jumps.getByRole('link', { name: 'Ready (1)' })).toBeVisible()

  await expect(page.locator('.board-column')).toHaveCount(5)
  expect(await page.evaluate(boardRow())).toEqual({ oneRow: true, scrolls: true, pageOverflow: false, visible: 5 })
  await page.evaluate(`document.querySelector('.board').scrollLeft = 0`)
  expect(await page.evaluate(columnFitsInBoard('done'))).toBe(false)

  await jumps.getByRole('link', { name: 'Done (7)' }).click()
  await expect(page.locator('#column-done')).toBeInViewport()
  await expect(page.locator('#column-done')).toBeFocused()
  expect(await page.evaluate(columnFitsInBoard('done'))).toBe(true)
  expect(await page.evaluate(columnFitsInBoard('backlog'))).toBe(false)
})

test('focusing a card scrolls its column into the board', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDemo(page)
  await expect(page.locator('.board-column[data-status="done"]')).toBeVisible()
  await page.evaluate(`(() => { document.querySelector('.board').scrollLeft = 0; window.scrollTo(0, 0) })()`)
  expect(await page.evaluate(columnFitsInBoard('done'))).toBe(false)

  const visible = page.locator('.board-column .card-link').first()
  await visible.focus()
  await expect(visible).toBeFocused()
  const stayed = await page.evaluate(`(() => ({ scrollLeft: document.querySelector('.board').scrollLeft, scrollY: window.scrollY }))()`) as { scrollLeft: number; scrollY: number }
  expect(stayed).toEqual({ scrollLeft: 0, scrollY: 0 })

  const link = page.locator('.board-column[data-status="done"] .card-link')
  await link.focus()
  await expect(link).toBeFocused()
  const moved = await page.evaluate(`(() => ({ scrollLeft: document.querySelector('.board').scrollLeft, scrollY: window.scrollY }))()`) as { scrollLeft: number; scrollY: number }
  expect(moved.scrollLeft).toBeGreaterThan(0)
  expect(moved.scrollY).toBe(0)
  expect(await page.evaluate(columnFitsInBoard('done'))).toBe(true)
})

test('focusing a card does not throw when its column has no scrollIntoView', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDemo(page)
  await expect(page.locator('.board-column[data-status="done"]')).toBeVisible()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(String(error)))

  await page.evaluate(`document.querySelector('.board').scrollLeft = 0`)
  expect(await page.evaluate(columnFitsInBoard('done'))).toBe(false)
  await page.locator('.board-column[data-status="done"]').evaluate('column => { Object.defineProperty(column, "scrollIntoView", { configurable: true, value: undefined }) }')
  const focused = await page.evaluate(`(() => {
    const link = document.querySelector('.board-column[data-status="done"] .card-link')
    const board = link.closest('.board')
    const before = board.scrollLeft
    try {
      link.focus({ preventScroll: true })
    } catch (error) {
      return { error: String(error), before, after: board.scrollLeft, focused: false }
    }
    return { error: '', before, after: board.scrollLeft, focused: document.activeElement === link }
  })()`) as { error: string; before: number; after: number; focused: boolean }
  expect(focused.error).toBe('')
  expect(focused.focused).toBe(true)
  // The row moves by the board's own scroll offset. The missing column method is not used.
  expect(focused.before).toBe(0)
  expect(focused.after).toBeGreaterThan(0)
  expect(errors).toEqual([])
  expect(await page.evaluate(columnFitsInBoard('done'))).toBe(true)
  expect(await page.evaluate('window.scrollY')).toBe(0)
  expect(await page.evaluate(boardRow())).toMatchObject({ oneRow: true, scrolls: true, pageOverflow: false, visible: 3 })
})

test('a fitting board is not a tab stop, and a narrower one scrolls as the only Board region', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 })
  await openDemo(page)
  await page.getByRole('button', { name: 'Show all' }).click()

  const board = page.locator('.board')
  const bounds = await board.boundingBox()
  expect(bounds?.x).toBeCloseTo(24)
  expect(bounds?.width).toBeCloseTo(1552)
  const jumps = page.getByRole('navigation', { name: 'Board columns' })
  await expect(jumps).toBeHidden()
  await expect(board).not.toHaveAttribute('tabindex')
  await expect(page.locator('.board-jump-links')).toHaveAttribute('data-overflows', 'false')
  await expect(page.getByRole('region', { name: 'Board', exact: true })).toHaveCount(1)
  expect(await page.evaluate(boardRow())).toMatchObject({ oneRow: true, scrolls: false, pageOverflow: false, visible: 5 })

  await page.setViewportSize({ width: 1024, height: 900 })
  await expect(board).toHaveAttribute('tabindex', '0')
  await expect(board).not.toHaveAttribute('role')
  await expect(page.locator('.board-jump-links')).toHaveAttribute('data-overflows', 'true')
  await expect(jumps.getByRole('link', { name: 'Done (7)' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Board', exact: true })).toHaveCount(1)
  expect(await page.evaluate(boardRow())).toMatchObject({ oneRow: true, scrolls: true, pageOverflow: false, visible: 5 })

  await jumps.getByRole('link', { name: 'Done (7)' }).focus()
  await page.keyboard.press('Tab')
  await expect(board).toBeFocused()
  await expect(page.getByRole('region', { name: 'Board', exact: true })).toHaveCount(1)

  await page.setViewportSize({ width: 1600, height: 900 })
  await expect(board).not.toHaveAttribute('tabindex')
  await expect(jumps).toBeHidden()
  await expect(page.locator('.board-jump-links')).toHaveAttribute('data-overflows', 'false')
  await expect(page.getByRole('region', { name: 'Board', exact: true })).toHaveCount(1)
})

test('the project board fills a wide viewport and other pages stay within 80rem', { tag: '@smoke' }, async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 })
  await openDemo(page)
  await expect(page.getByRole('region', { name: 'Board', exact: true })).toBeVisible()

  const board = await page.evaluate(appShell()) as AppShell
  expect(board.maxWidth).toBe('none')
  expect(board.x).toBeCloseTo(0, 0)
  expect(board.width).toBeCloseTo(board.clientWidth, 0)
  expect(board.width).toBeGreaterThan(board.cap)
  expect(board.boardLeft).toBeCloseTo(board.contentLeft, 0)
  expect(board.boardWidth).toBeCloseTo(board.contentWidth, 0)
  expect(board.pageOverflow).toBe(false)

  const projectNav = page.getByRole('navigation', { name: 'Project', exact: true })
  await projectNav.getByRole('link', { name: 'Sprints' }).click()
  await expect(page).toHaveURL(/\/sprints$/)
  await expect(page.getByRole('region', { name: 'Sprints', exact: true })).toBeVisible()
  const sprints = await page.evaluate(appShell()) as AppShell
  expect(sprints.maxWidth).toBe(`${sprints.cap}px`)
  expect(sprints.width).toBeCloseTo(sprints.cap, 0)
  expect(sprints.x).toBeCloseTo((sprints.clientWidth - sprints.cap) / 2, 0)
  expect(sprints.pageOverflow).toBe(false)

  await projectNav.getByRole('link', { name: 'Board' }).click()
  await expect(page).not.toHaveURL(/\/sprints$/)
  await expect(page.locator('.board')).toBeVisible()
  const returned = await page.evaluate(appShell()) as AppShell
  expect(returned.maxWidth).toBe('none')
  expect(returned.width).toBeCloseTo(returned.clientWidth, 0)
  expect(returned.boardWidth).toBeCloseTo(returned.contentWidth, 0)

  await page.getByRole('link', { name: 'Accessibility pass', exact: true }).click()
  await expect(page).toHaveURL(/\/issues\//)
  await expect(page.getByRole('heading', { name: 'Accessibility pass', level: 2 })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Board', exact: true })).toHaveCount(0)
  const issue = await page.evaluate(appShell()) as AppShell
  expect(issue.maxWidth).toBe(`${issue.cap}px`)
  expect(issue.width).toBeCloseTo(issue.cap, 0)
  expect(issue.x).toBeCloseTo((issue.clientWidth - issue.cap) / 2, 0)

  const mainNav = page.getByRole('navigation', { name: 'Main' })
  await mainNav.getByRole('link', { name: 'Projects' }).click()
  await expect(page.getByRole('heading', { name: 'Projects', level: 2 })).toBeVisible()
  await expect(page.getByRole('link', { name: 'SprintLab (demo)' })).toBeVisible()
  const projects = await page.evaluate(appShell()) as AppShell
  expect(projects.maxWidth).toBe(`${projects.cap}px`)
  expect(projects.width).toBeCloseTo(projects.cap, 0)
  expect(projects.x).toBeCloseTo((projects.clientWidth - projects.cap) / 2, 0)

  await mainNav.getByRole('link', { name: 'Your data' }).click()
  await expect(page).toHaveURL(/\/data$/)
  await expect(page.getByRole('heading', { name: 'Your data', level: 2 })).toBeVisible()
  const data = await page.evaluate(appShell()) as AppShell
  expect(data.maxWidth).toBe(`${data.cap}px`)
  expect(data.width).toBeCloseTo(data.cap, 0)
  expect(data.x).toBeCloseTo((data.clientWidth - data.cap) / 2, 0)
})

test('an empty overflowing board keeps its jump list hidden', async ({ page }) => {
  const now = '2026-11-01T00:00:00.000Z'
  await page.addInitScript((stored) => {
    localStorage.setItem('sprintlab:data', stored)
  }, JSON.stringify({
    schemaVersion: 1,
    projects: [{
      id: 'p1',
      name: 'Wide empty',
      description: '',
      createdAt: now,
      updatedAt: now,
      customStatuses: [{ id: 'custom:1', name: 'Waiting on vendor', category: 'in_progress' }],
    }],
    workItems: [],
    sprints: [],
  }))
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/projects/p1')

  await expect(page.getByText('No work items yet. New items start in Backlog.')).toBeVisible()
  await expect(page.locator('.board-column')).toHaveCount(6)
  const jumps = page.locator('.board-jump-links')
  await expect(jumps).toHaveAttribute('hidden', '')
  await expect(jumps).toHaveAttribute('data-overflows', 'false')
  await expect(jumps).toHaveCSS('display', 'none')
  await expect(page.getByRole('navigation', { name: 'Board columns' })).toBeHidden()
  for (const name of ['Backlog (0)', 'Ready (0)', 'In Progress (0)', 'Review (0)', 'Done (0)', 'Waiting on vendor (0)']) {
    await expect(jumps.getByRole('link', { name, includeHidden: true })).toBeHidden()
  }

  const board = page.locator('.board')
  await expect(board).toHaveAttribute('tabindex', '0')
  await expect(board).not.toHaveAttribute('role')
  await expect(page.getByRole('region', { name: 'Board', exact: true })).toHaveCount(1)
  expect(await page.evaluate(boardRow())).toMatchObject({ oneRow: true, scrolls: true, pageOverflow: false, visible: 6 })

  await board.focus()
  await expect(board).toBeFocused()
  await expect(page.getByRole('region', { name: 'Board', exact: true })).toHaveCount(1)
  await expect(jumps).toHaveCSS('display', 'none')
  expect(await page.evaluate('window.scrollY')).toBe(0)
})

test('focusing a card on the left scrolls the board back without moving the page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openDemo(page)
  await expect(page.locator('.board-column[data-status="done"]')).toBeVisible()
  await page.evaluate(`(() => { document.querySelector('.board').scrollLeft = 0; window.scrollTo(0, 0) })()`)

  const done = page.locator('.board-column[data-status="done"] .card-link')
  await done.focus()
  await expect(done).toBeFocused()
  expect(await page.evaluate(columnFitsInBoard('done'))).toBe(true)
  expect(await page.evaluate(columnFitsInBoard('in_progress'))).toBe(false)
  const scrolled = await page.evaluate('document.querySelector(".board").scrollLeft') as number
  expect(scrolled).toBeGreaterThan(0)

  const earlier = page.locator('.board-column[data-status="in_progress"] .card-link')
  await earlier.focus()
  await expect(earlier).toBeFocused()
  const back = await page.evaluate('document.querySelector(".board").scrollLeft') as number
  expect(back).toBeLessThan(scrolled)
  expect(await page.evaluate(columnFitsInBoard('in_progress'))).toBe(true)
  expect(await page.evaluate('window.scrollY')).toBe(0)
})
