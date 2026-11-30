import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { expect, test } from '@playwright/test'

// Source areas this spec covers, read by the agent-pipeline test map:
// @covers src/features/sprints/**
// @covers src/features/workItems/**
// @covers src/features/*.tsx
// @covers src/components/**
// @covers src/index.css

async function openDemo(page: import('@playwright/test').Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'add a demo project' }).click()
  await page.getByRole('link', { name: 'SprintLab (demo)' }).click()
}

test('active work, explicit all-items filter, assignment, and completion stay accessible', async ({ page }) => {
  await openDemo(page)
  await expect(page.getByLabel('Show')).toHaveValue(/.+/)
  await expect(page.locator('.card')).toHaveCount(3)
  await expect(page.locator('.current-sprint')).toHaveCount(0)
  await page.getByRole('button', { name: 'Show all' }).click()
  await expect(page).toHaveURL(/sprint=all/)
  await page.reload()
  await expect(page.getByLabel('Show')).toHaveValue('all')
  expect(await page.locator('.card').count()).toBeGreaterThan(3)
  const card = page.locator('.card').first()
  const title = (await card.getByRole('heading').textContent()) ?? ''
  await card.getByRole('link', { name: title, exact: true }).click()
  await expect(page.getByLabel('Sprint', { exact: true })).toBeVisible()
  await expect(page.locator('.issue-page').getByRole('list')).toBeVisible()
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(page.getByLabel('Show')).toHaveValue('all')
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  await expect(page.locator('.sprint-history')).not.toHaveAttribute('open')
  await page.getByText('Sprint actions', { exact: true }).click()
  await page.getByRole('button', { name: 'Complete Sprint 3', exact: true }).click()
  await page.getByRole('button', { name: 'Complete sprint', exact: true }).click()
  await expect(page.locator('.sprint-history')).toHaveAttribute('open')
  await expect(page.locator('.announcement')).toBeFocused()
  await page.getByRole('button', { name: 'Start Sprint 4', exact: true }).click()
  await expect(page.locator('.announcement')).toHaveText('Sprint 4 started.')
  await expect(page.locator('.announcement')).toBeFocused()
  await page.getByRole('button', { name: /review and retro for Sprint 3$/i }).click()
  await expect(page.getByLabel('What was delivered?')).toBeVisible()
  await page.getByRole('link', { name: 'Board', exact: true }).click()
  await expect(page.getByLabel('Show')).toHaveValue('all')
})

test('appearance follows system, remembers overrides, and fits narrow screens', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await openDemo(page)
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'light dark')
  await expect(page.locator('body')).toHaveCSS('color', 'rgb(233, 237, 244)')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(17, 19, 24)')
  await page.getByLabel('Appearance').selectOption('light')
  await expect(page.locator('body')).toHaveCSS('color', 'rgb(28, 25, 21)')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(243, 239, 230)')
  await page.reload()
  await expect(page.getByLabel('Appearance')).toHaveValue('light')
  await page.getByLabel('Appearance').selectOption('dark')
  await expect(page.locator('body')).toHaveCSS('color', 'rgb(233, 237, 244)')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(17, 19, 24)')
  for (const width of [1280, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 860 })
    const overflow = await page.evaluate('document.documentElement.scrollWidth > window.innerWidth')
    expect(overflow, `horizontal overflow at ${width}px`).toBe(false)
    for (const control of await page.locator('button:visible, select:visible, summary:visible').all()) {
      const bounds = await control.boundingBox()
      expect(bounds?.height, `small target: ${await control.textContent()}`).toBeGreaterThanOrEqual(44)
    }
  }
  await page.getByRole('link', { name: 'Your data', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Download all data' })).toBeVisible()
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark')
})


test('light and dark forms pass browser accessibility checks and contain long content', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'add a demo project' }).click()
  const edit = await page.getByRole('button', { name: 'Edit SprintLab (demo)' }).boundingBox()
  expect(edit?.height).toBe(44)
  expect(edit?.width).toBeGreaterThan(48)
  await page.getByRole('link', { name: 'SprintLab (demo)' }).click()
  // Evaluated over the DevTools protocol, so the production CSP (no inline scripts) stays on during the check.
  await page.evaluate(readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8'))
  for (const appearance of ['light', 'dark']) {
    await page.getByLabel('Appearance').selectOption(appearance)
    await page.getByRole('button', { name: 'New work item' }).click()
    const title = `Long ${appearance} ${'A'.repeat(100)}`
    await page.getByLabel('Title (required)').fill(title)
    await page.getByLabel('Description').fill('https://example.com/' + 'long-content'.repeat(25))
    const violations = await page.evaluate(`axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] }
    }).then(result => result.violations.map(({id, nodes}) => ({id, targets: nodes.map(node => node.target)})))`)
    expect(violations, `${appearance} accessibility`).toEqual([])
    expect(await page.evaluate('document.documentElement.scrollWidth > window.innerWidth')).toBe(false)
    await page.getByRole('button', { name: 'Create work item', exact: true }).click()
    const longCard = page.locator('.card').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
    await expect(longCard).toBeVisible()
    await longCard.getByRole('link', { name: title, exact: true }).click()
    expect(await page.evaluate('document.documentElement.scrollWidth > window.innerWidth')).toBe(false)
    await page.getByRole('link', { name: 'Back to board' }).click()
    await page.getByRole('button', { name: 'Delete project', exact: true }).click()
    const dangerViolations = await page.evaluate(`axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] }
    }).then(result => result.violations.map(({id, nodes}) => ({id, targets: nodes.map(node => node.target)})))`)
    expect(dangerViolations, `${appearance} destructive confirmation accessibility`).toEqual([])
    await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  }
})


test('project and sprint progress update from real status changes and retain their scope', async ({ page }) => {
  await openDemo(page)
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  const progress = page.getByRole('progressbar', { name: 'Sprint work for Sprint 3' })
  await expect(progress).toHaveAttribute('value', '1')
  await expect(progress).toHaveAttribute('max', '3')
  await page.getByRole('link', { name: 'View sprint board', exact: true }).click()
  const title = 'Data safety: delete, export and import'
  await page.getByRole('link', { name: title, exact: true }).click()
  await page.getByLabel('Status', { exact: true }).selectOption({ label: 'Done' })
  await page.getByRole('link', { name: 'Back to board' }).click()
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  await expect(progress).toHaveAttribute('value', '2')
  await expect(progress).toHaveAttribute('aria-valuetext', '2 of 3 items done')
  await page.getByRole('link', { name: 'Board', exact: true }).click()
  await page.getByLabel('Show').selectOption('none')
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  await expect(progress).toHaveAttribute('value', '2')
  await expect(progress).toHaveAttribute('max', '3')
  await page.getByRole('link', { name: 'Projects', exact: true }).click()
  const project = page.getByRole('progressbar', { name: 'Project work for SprintLab (demo)' })
  await expect(project).toHaveAttribute('value', '8')
  await expect(project).toHaveAttribute('max', '12')
  await page.reload()
  await expect(project).toHaveAttribute('aria-valuetext', '8 of 12 items done')
})
