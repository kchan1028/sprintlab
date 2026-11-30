import { readFile } from 'node:fs/promises'
import { expect, test, type Download, type Page } from '@playwright/test'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

// @covers src/features/workItems/Board.tsx
// @covers src/features/workItems/WorkItemPage.tsx
// @covers src/features/workItems/WorkItemsSection.tsx
// @covers src/domain/storyExport.ts
// @covers src/lib/download.ts
// @covers src/lib/storyPdf.ts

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

/** The text drawn on every page of a downloaded PDF, read with pdf.js, whitespace collapsed. */
async function pdfText(download: Download) {
  const path = await download.path()
  expect(path).toBeTruthy()
  const bytes = new Uint8Array(await readFile(path!))
  expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
  const pdf = await getDocument({ data: bytes, disableFontFace: true }).promise
  const pages: string[] = []
  for (let number = 1; number <= pdf.numPages; number += 1) {
    const content = await (await pdf.getPage(number)).getTextContent()
    pages.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '))
  }
  return pages.join(' ').replace(/\s+/g, ' ')
}

async function expectExportOnIssue(page: Page, accessibleName: string) {
  const issue = page.locator('.issue-page')
  await expect(page.locator('.card').getByRole('button', { name: /export/i, includeHidden: true })).toHaveCount(0)
  await expect(issue.getByRole('button', { name: /export/i, includeHidden: true })).toHaveCount(1)
  await expect(page.getByRole('button', { name: /markdown/i, includeHidden: true })).toHaveCount(0)
  const exportButton = issue.getByRole('button', { name: accessibleName })
  await expect(exportButton).toBeVisible()
  await expect(exportButton).toHaveText('Export')
  await expect(exportButton.locator('xpath=ancestor::details')).toHaveCount(0)
  return exportButton
}

test('Export sits on the issue page and downloads a PDF', { tag: '@smoke' }, async ({ page }) => {
  await seed(page)
  await page.goto('/projects/p1')

  const story = card(page, /^In Progress/, 'Fix login')
  await expect(story.getByRole('button', { name: /export/i })).toHaveCount(0)
  await story.getByRole('link', { name: 'Fix login', exact: true }).click()
  const storyExport = await expectExportOnIssue(page, 'Export Fix login as PDF')
  await expect(page.getByRole('button', { name: 'Edit issue', exact: true })).toBeVisible()

  const storyDownload = page.waitForEvent('download')
  await storyExport.click()
  const storyFile = await storyDownload
  expect(storyFile.suggestedFilename()).toBe('alex-kim-proj-12-fix-login.pdf')
  const storyPdf = await pdfText(storyFile)
  expect(storyPdf.startsWith('[PROJ-12] Fix login ')).toBe(true)
  for (const text of [
    '[PROJ-12] Fix login',
    'Type Story',
    'Status In Progress',
    'Priority High',
    'Assignee Alex Kim',
    'Sprint None',
    'Project Bike calculator',
    'Description Users cannot sign in.',
    'Acceptance criteria',
    'Session survives reload',
    'Page 1 of 1',
  ]) {
    expect(storyPdf).toContain(text)
  }
  await expect(page.getByRole('status').filter({ hasText: 'Exported alex-kim-proj-12-fix-login.pdf.' })).toBeVisible()
  await expect(page.locator('.issue-page')).toBeVisible()

  await page.getByRole('link', { name: 'Back to board' }).click()
  const bug = card(page, /^Backlog/, 'Crash on save')
  await bug.getByRole('link', { name: 'Crash on save', exact: true }).click()
  const bugExport = await expectExportOnIssue(page, 'Export Crash on save as PDF')
  const bugDownload = page.waitForEvent('download')
  await bugExport.click()
  const bugFile = await bugDownload
  expect(bugFile.suggestedFilename()).toBe('unassigned-3f9a2c1b-crash-on-save.pdf')
  const bugPdf = await pdfText(bugFile)
  expect(bugPdf.startsWith('[3f9a2c1b] Crash on save ')).toBe(true)
  for (const text of [
    '[3f9a2c1b] Crash on save',
    'Type Bug',
    'Assignee Unassigned',
    'Description No description.',
    'The save error stays on screen',
  ]) {
    expect(bugPdf).toContain(text)
  }
  await expect(page.locator('.issue-page')).toBeVisible()
})

test('exporting leaves the board and the stored story intact', async ({ page }) => {
  // pdfmake rewrites the lists it is given; the story's own criteria must never be handed to it.
  await seed(page)
  await page.goto('/projects/p1')
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))

  const story = card(page, /^In Progress/, 'Fix login')
  await story.getByRole('link', { name: 'Fix login', exact: true }).click()
  const download = page.waitForEvent('download')
  await (await expectExportOnIssue(page, 'Export Fix login as PDF')).click()
  await download
  await expect(page.getByRole('status').filter({ hasText: 'Exported' })).toBeVisible()

  await expect(page.locator('.issue-page').getByRole('listitem').filter({ hasText: 'Session survives reload' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toHaveCount(0)
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('sprintlab:data') ?? '{}'))
  expect(stored.workItems.find((item: { id: string }) => item.id === 'w-jira').acceptanceCriteria).toEqual(['Session survives reload'])
  expect(errors).toEqual([])
})

test('Export stays on the issue page while the board form hides card actions', async ({ page }) => {
  await seed(page)
  await page.goto('/projects/p1')

  await page.getByRole('button', { name: 'New work item' }).click()
  await expect(page.getByRole('heading', { name: 'New work item', level: 3 })).toBeVisible()

  const story = card(page, /^In Progress/, 'Fix login')
  await expect(story.getByRole('button', { name: 'Edit Fix login' })).toHaveCount(0)
  await expect(story.getByRole('button', { name: /export/i })).toHaveCount(0)
  await story.getByRole('link', { name: 'Fix login', exact: true }).click()
  const exportButton = await expectExportOnIssue(page, 'Export Fix login as PDF')
  await expect(page.getByRole('button', { name: 'Edit issue', exact: true })).toBeVisible()

  const download = page.waitForEvent('download')
  await exportButton.click()
  expect((await download).suggestedFilename()).toBe('alex-kim-proj-12-fix-login.pdf')
  await expect(page.locator('.issue-page')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'New work item', level: 3 })).toHaveCount(0)
})
