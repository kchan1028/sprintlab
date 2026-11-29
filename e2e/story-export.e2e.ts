import { readFile } from 'node:fs/promises'
import { expect, test, type Download, type Locator, type Page } from '@playwright/test'

// @covers src/features/workItems/Board.tsx
// @covers src/features/workItems/WorkItemsSection.tsx
// @covers src/domain/storyExport.ts
// @covers src/lib/download.ts

const NOW = '2026-11-01T00:00:00.000Z'

function workItem(overrides: Record<string, unknown>) {
  return {
    id: 'w1',
    projectId: 'p1',
    type: 'story',
    title: 'Fix login',
    description: 'Users cannot sign in.',
    priority: 'high',
    acceptanceCriteria: ['Session survives reload'],
    status: 'in_progress',
    sprintId: null as string | null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

async function seed(page: Page) {
  const data = {
    schemaVersion: 1,
    projects: [{ id: 'p1', name: 'Bike calculator', description: '', createdAt: NOW, updatedAt: NOW }],
    assignees: [{ id: 'a1', name: 'Alex Kim' }],
    workItems: [
      workItem({
        id: 'w-jira',
        title: 'Fix login',
        jiraIssueKey: 'PROJ-12',
        assigneeId: 'a1',
        status: 'in_progress',
      }),
      workItem({
        id: '3f9a2c1b-bug',
        type: 'bug',
        title: 'Crash on save',
        description: '',
        priority: 'medium',
        acceptanceCriteria: ['The save error stays on screen'],
        status: 'backlog',
      }),
    ],
    sprints: [],
  }
  await page.addInitScript((stored) => {
    if (!sessionStorage.getItem('story-export-seeded')) {
      localStorage.setItem('sprintlab:data', stored)
      sessionStorage.setItem('story-export-seeded', '1')
    }
  }, JSON.stringify(data))
}

function card(page: Page, column: RegExp, title: string) {
  return page
    .getByRole('region', { name: column })
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
}

async function markdownOf(download: Download) {
  const path = await download.path()
  expect(path).toBeTruthy()
  return readFile(path!, 'utf8')
}

async function expectExportOnCard(item: Locator, accessibleName: string) {
  const details = item.locator('details')
  await expect(details).not.toHaveAttribute('open')
  await expect(details.getByRole('button', { name: /Export/ })).toHaveCount(0)
  const exportButton = item.locator('.card-actions').getByRole('button', { name: accessibleName })
  await expect(exportButton).toBeVisible()
  await expect(exportButton).toHaveText('Export')
  const exportBox = await exportButton.boundingBox()
  const detailsBox = await details.boundingBox()
  expect(exportBox).not.toBeNull()
  expect(detailsBox).not.toBeNull()
  expect(exportBox!.y).toBeLessThan(detailsBox!.y)
  return exportButton
}

test('Export sits on the card and downloads Markdown without opening details', { tag: '@smoke' }, async ({ page }) => {
  await seed(page)
  await page.goto('/projects/p1')

  const story = card(page, /^In Progress/, 'Fix login')
  const storyExport = await expectExportOnCard(story, 'Export Fix login as Markdown')
  await expect(story.getByRole('button', { name: 'Edit Fix login' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export as Markdown for Fix login' })).toHaveCount(0)

  const storyDownload = page.waitForEvent('download')
  await storyExport.click()
  const storyFile = await storyDownload
  expect(storyFile.suggestedFilename()).toBe('sprintlab-alex-kim-proj-12-fix-login.md')
  const storyMarkdown = await markdownOf(storyFile)
  expect(storyMarkdown).toMatch(/^# Fix login\n/)
  expect(storyMarkdown).toContain('- Ticket: PROJ-12')
  expect(storyMarkdown).toContain('- Project: Bike calculator')
  expect(storyMarkdown).toContain('- Type: Story')
  expect(storyMarkdown).toContain('- Status: In Progress')
  expect(storyMarkdown).toContain('- Priority: High')
  expect(storyMarkdown).toContain('- Assignee: Alex Kim')
  expect(storyMarkdown).toContain('- Sprint: No sprint')
  expect(storyMarkdown).toContain('Users cannot sign in.')
  expect(storyMarkdown).toContain('- [ ] Session survives reload')
  await expect(story.locator('details')).not.toHaveAttribute('open')

  const bug = card(page, /^Backlog/, 'Crash on save')
  const bugExport = await expectExportOnCard(bug, 'Export Crash on save as Markdown')
  const bugDownload = page.waitForEvent('download')
  await bugExport.click()
  const bugFile = await bugDownload
  expect(bugFile.suggestedFilename()).toBe('sprintlab-unassigned-3f9a2c1b-crash-on-save.md')
  const bugMarkdown = await markdownOf(bugFile)
  expect(bugMarkdown).toMatch(/^# Crash on save\n/)
  expect(bugMarkdown).toContain('- Ticket: 3f9a2c1b')
  expect(bugMarkdown).toContain('- Type: Bug')
  expect(bugMarkdown).toContain('- Assignee: Unassigned')
  expect(bugMarkdown).toContain('No description.')
  expect(bugMarkdown).toContain('- [ ] The save error stays on screen')
  await expect(bug.locator('details')).not.toHaveAttribute('open')
})

test('Export stays on the card while a form hides Edit', async ({ page }) => {
  await seed(page)
  await page.goto('/projects/p1')

  await page.getByRole('button', { name: 'New work item' }).click()
  await expect(page.getByRole('heading', { name: 'New work item', level: 3 })).toBeVisible()

  const story = card(page, /^In Progress/, 'Fix login')
  await expect(story.getByRole('button', { name: 'Edit Fix login' })).toHaveCount(0)
  const exportButton = await expectExportOnCard(story, 'Export Fix login as Markdown')

  const download = page.waitForEvent('download')
  await exportButton.click()
  expect((await download).suggestedFilename()).toBe('sprintlab-alex-kim-proj-12-fix-login.md')
  await expect(story.locator('details')).not.toHaveAttribute('open')
  await expect(page.getByRole('heading', { name: 'New work item', level: 3 })).toBeVisible()
})
