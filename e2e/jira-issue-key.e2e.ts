import { expect, test, type Page } from '@playwright/test'

// @covers src/features/workItems/Board.tsx

const NOW = '2026-11-01T00:00:00.000Z'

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

async function seed(page: Page, data: unknown) {
  await page.addInitScript((stored) => {
    if (!sessionStorage.getItem('jira-key-seeded')) {
      localStorage.setItem('sprintlab:data', stored)
      sessionStorage.setItem('jira-key-seeded', '1')
    }
  }, JSON.stringify(data))
}

function card(page: Page, column: RegExp, title: string) {
  return page
    .getByRole('region', { name: column })
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
}

test('@smoke the board shows a Jira issue key on an imported card and omits it on a local card', async ({ page }) => {
  await seed(page, {
    schemaVersion: 1,
    projects: [{ id: 'p1', name: 'Bike calculator', description: '', createdAt: NOW, updatedAt: NOW }],
    workItems: [
      workItem({
        id: 'w-jira',
        title: 'Fix brakes',
        status: 'backlog',
        description: 'Pad is worn',
        jiraIssueKey: 'BIKE-53',
      }),
      workItem({
        id: 'w-local',
        title: 'Local only',
        status: 'ready',
        description: 'Jira issue BIKE-99',
      }),
    ],
    sprints: [],
  })
  await page.goto('/projects/p1')

  const imported = card(page, /^Backlog/, 'Fix brakes')
  const local = card(page, /^Ready/, 'Local only')
  await expect(imported.getByText('Jira issue: BIKE-53', { exact: true })).toBeVisible()
  await expect(local.getByText(/Jira issue:/)).toHaveCount(0)

  await local.getByRole('link', { name: 'Local only', exact: true }).click()
  await expect(page.locator('.issue-page-content > .item-description')).toHaveText('Jira issue BIKE-99')
  await expect(page.locator('.issue-page-header .item-meta')).toHaveText(/Bike calculator$/)
  await page.getByRole('link', { name: 'Back to board' }).click()
  await expect(local.getByText(/Jira issue:/)).toHaveCount(0)

  await imported.getByRole('link', { name: 'Fix brakes', exact: true }).click()
  await page.getByLabel('Status', { exact: true }).selectOption({ label: 'Ready' })
  await page.getByRole('link', { name: 'Back to board' }).click()
  const moved = card(page, /^Ready/, 'Fix brakes')
  await expect(moved.getByText('Jira issue: BIKE-53', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: /^Backlog/ }).getByText(/Jira issue:/)).toHaveCount(0)
  await expect(local.getByText(/Jira issue:/)).toHaveCount(0)

  await page.reload()
  await expect(card(page, /^Ready/, 'Fix brakes').getByText('Jira issue: BIKE-53', { exact: true })).toBeVisible()
  await expect(card(page, /^Ready/, 'Local only').getByText(/Jira issue:/)).toHaveCount(0)

  await card(page, /^Ready/, 'Fix brakes').getByRole('link', { name: 'Fix brakes', exact: true }).click()
  await page.getByRole('button', { name: 'Edit issue', exact: true }).click()
  await page.getByLabel('Title (required)').fill('Fix front brakes')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await page.getByRole('link', { name: 'Back to board' }).click()
  const renamed = card(page, /^Ready/, 'Fix front brakes')
  await expect(renamed.getByText('Jira issue: BIKE-53', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Fix brakes', exact: true })).toHaveCount(0)
  await expect(card(page, /^Ready/, 'Local only').getByText(/Jira issue:/)).toHaveCount(0)
})
