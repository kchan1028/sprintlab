import { readFile } from 'node:fs/promises'
import { expect, test, type Download, type Locator, type Page } from '@playwright/test'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

// @covers src/features/workItems/Board.tsx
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

async function expectExportOnCard(item: Locator, accessibleName: string) {
  // Exactly one export control per card, counting hidden ones (e.g. a leftover inside the closed disclosure).
  await expect(item.getByRole('button', { name: /export/i, includeHidden: true })).toHaveCount(1)
  await expect(item.page().getByRole('button', { name: /markdown/i, includeHidden: true })).toHaveCount(0)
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

test('Export sits on the card and downloads a PDF without opening details', { tag: '@smoke' }, async ({ page }) => {
  await seed(page)
  await page.goto('/projects/p1')

  const story = card(page, /^In Progress/, 'Fix login')
  const storyExport = await expectExportOnCard(story, 'Export Fix login as PDF')
  await expect(story.getByRole('button', { name: 'Edit Fix login' })).toBeVisible()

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
  await expect(story.locator('details')).not.toHaveAttribute('open')

  const bug = card(page, /^Backlog/, 'Crash on save')
  const bugExport = await expectExportOnCard(bug, 'Export Crash on save as PDF')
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
  await expect(bug.locator('details')).not.toHaveAttribute('open')
})

test('exporting leaves the board and the stored story intact', async ({ page }) => {
  // pdfmake rewrites the lists it is given; the story's own criteria must never be handed to it.
  await seed(page)
  await page.goto('/projects/p1')
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))

  const story = card(page, /^In Progress/, 'Fix login')
  const download = page.waitForEvent('download')
  await (await expectExportOnCard(story, 'Export Fix login as PDF')).click()
  await download
  await expect(page.getByRole('status').filter({ hasText: 'Exported' })).toBeVisible()

  await story.locator('summary').click()
  await expect(story.getByRole('listitem').filter({ hasText: 'Session survives reload' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Something went wrong' })).toHaveCount(0)
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('sprintlab:data') ?? '{}'))
  expect(stored.workItems.find((item: { id: string }) => item.id === 'w-jira').acceptanceCriteria).toEqual(['Session survives reload'])
  expect(errors).toEqual([])
})

test('Export stays on the card while a form hides Edit', async ({ page }) => {
  await seed(page)
  await page.goto('/projects/p1')

  await page.getByRole('button', { name: 'New work item' }).click()
  await expect(page.getByRole('heading', { name: 'New work item', level: 3 })).toBeVisible()

  const story = card(page, /^In Progress/, 'Fix login')
  await expect(story.getByRole('button', { name: 'Edit Fix login' })).toHaveCount(0)
  const exportButton = await expectExportOnCard(story, 'Export Fix login as PDF')

  const download = page.waitForEvent('download')
  await exportButton.click()
  expect((await download).suggestedFilename()).toBe('alex-kim-proj-12-fix-login.pdf')
  await expect(story.locator('details')).not.toHaveAttribute('open')
  await expect(page.getByRole('heading', { name: 'New work item', level: 3 })).toBeVisible()
})
