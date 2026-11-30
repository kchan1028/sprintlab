import { expect, test, type Locator, type Page } from '@playwright/test'

// @covers src/domain/jiraCsv.ts
// @covers src/domain/types.ts
// @covers src/features/data/**
// @covers src/features/workItems/Board.tsx
// @covers src/repository/validate.ts
// @covers src/state/appReducer.ts

const NOW = '2026-11-01T00:00:00.000Z'
const NOTES = 'Keep my notes\n\nJira comments\n\nOld text'

const COMMENT_CSV = [
  'Summary,Issue key,Description,Comment,Comment',
  'Fix brakes,BIKE-1,Pad worn,"04/Sep/24 10:15 AM;Jane Doe;Replace the pads","05/Sep/24 9:00 AM;712020:abc;Second; still one comment"',
  'Check tires,BIKE-2,,,',
  'Note only,BIKE-3,,Just a note,',
  'Plain text,BIKE-4,,Check brakes; inspect pads; replace cable,',
  'Numeric date,BIKE-5,,"29/10/22 21:40 PM;admin;Import comment",',
].join('\n')

function project(id: string, name: string) {
  return { id, name, description: '', createdAt: NOW, updatedAt: NOW }
}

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

function appData(overrides: { projects?: unknown[]; workItems?: unknown[]; sprints?: unknown[] } = {}) {
  return {
    schemaVersion: 1,
    projects: overrides.projects ?? [],
    workItems: overrides.workItems ?? [],
    sprints: overrides.sprints ?? [],
  }
}

async function seed(page: Page, data: unknown) {
  const raw = JSON.stringify(data)
  await page.addInitScript((stored) => {
    if (!sessionStorage.getItem('jira-comments-seeded')) {
      localStorage.setItem('sprintlab:data', stored)
      sessionStorage.setItem('jira-comments-seeded', '1')
    }
  }, raw)
  return raw
}

async function stored(page: Page) {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key)
    return raw === null ? null : JSON.parse(raw) as { workItems: Record<string, unknown>[] }
  }, 'sprintlab:data')
}

async function uploadCsv(page: Page, name: string, contents: string) {
  await page.getByLabel('Jira CSV file (.csv)').setInputFiles({
    name,
    mimeType: 'text/csv',
    buffer: Buffer.from(contents, 'utf8'),
  })
}

function card(page: Page, title: string) {
  return page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
}

function commentList(item: Locator) {
  return item.locator('h5', { hasText: 'Jira comments' }).locator('xpath=following-sibling::ul[1]')
}

test('@smoke a Jira CSV keeps comments off the description and shows them on the card', async ({ page }) => {
  await seed(page, appData({ projects: [project('p1', 'Bike calculator')] }))
  await page.goto('/data')

  const jira = page.getByRole('region', { name: 'Import from Jira' })
  await expect(jira).toContainText('Comments are saved on the work item, separate from its description.')

  await uploadCsv(page, 'comments.csv', COMMENT_CSV)
  await expect(page.getByRole('heading', { name: '5 issues ready to import from comments.csv' })).toBeVisible()
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText('5 to add and 0 to update.')).toBeVisible()
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported comments.csv into Bike calculator. Added 5 and updated 0.')

  const saved = await stored(page)
  const byKey = Object.fromEntries((saved?.workItems ?? []).map((item) => [item.jiraIssueKey, item]))
  expect(byKey['BIKE-1']).toMatchObject({
    title: 'Fix brakes',
    description: 'Jira issue BIKE-1\n\nPad worn',
    jiraComments: [
      '04/Sep/24 10:15 AM — Jane Doe\nReplace the pads',
      '05/Sep/24 9:00 AM — 712020:abc\nSecond; still one comment',
    ],
  })
  expect(byKey['BIKE-2']).toMatchObject({ description: 'Jira issue BIKE-2', jiraComments: [] })
  expect(byKey['BIKE-3']).toMatchObject({ description: 'Jira issue BIKE-3', jiraComments: ['Just a note'] })
  expect(byKey['BIKE-4']).toMatchObject({
    description: 'Jira issue BIKE-4',
    jiraComments: ['Check brakes; inspect pads; replace cable'],
  })
  expect(byKey['BIKE-5']).toMatchObject({
    description: 'Jira issue BIKE-5',
    jiraComments: ['29/10/22 21:40 PM — admin\nImport comment'],
  })
  for (const key of ['BIKE-1', 'BIKE-3', 'BIKE-4', 'BIKE-5']) {
    const item = byKey[key] as { description: string; jiraComments: string[] }
    for (const comment of item.jiraComments) {
      expect(item.description).not.toContain(comment)
    }
  }

  await page.goto('/projects/p1')
  const brakes = card(page, 'Fix brakes')
  const tires = card(page, 'Check tires')
  const note = card(page, 'Note only')
  const plain = card(page, 'Plain text')
  const numeric = card(page, 'Numeric date')

  await brakes.getByText('Details and sprint').click()
  await expect(brakes.locator('p.item-description')).toContainText('Pad worn')
  await expect(brakes.locator('p.item-description')).not.toContainText('Replace the pads')
  await expect(brakes.locator('p.item-description')).not.toContainText('still one comment')
  await expect(brakes.getByRole('heading', { name: 'Jira comments', level: 5 })).toBeVisible()
  const brakeComments = commentList(brakes)
  await expect(brakeComments.getByRole('listitem')).toHaveCount(2)
  await expect(brakeComments.getByRole('listitem').nth(0)).toContainText('04/Sep/24 10:15 AM — Jane Doe')
  await expect(brakeComments.getByRole('listitem').nth(0)).toContainText('Replace the pads')
  await expect(brakeComments.getByRole('listitem').nth(1)).toContainText('05/Sep/24 9:00 AM — 712020:abc')
  await expect(brakeComments.getByRole('listitem').nth(1)).toContainText('Second; still one comment')

  await tires.getByText('Details and sprint').click()
  await expect(tires.locator('h5', { hasText: 'Jira comments' })).toHaveCount(0)
  await expect(tires.locator('p.item-description')).toHaveText('Jira issue BIKE-2')

  await note.getByText('Details and sprint').click()
  await expect(commentList(note).getByRole('listitem')).toHaveText('Just a note')
  await expect(note.locator('p.item-description')).not.toContainText('Just a note')

  await plain.getByText('Details and sprint').click()
  await expect(commentList(plain).getByRole('listitem')).toHaveCount(1)
  await expect(commentList(plain).getByRole('listitem')).toHaveText('Check brakes; inspect pads; replace cable')
  await expect(plain.locator('p.item-description')).not.toContainText('inspect pads')

  await numeric.getByText('Details and sprint').click()
  await expect(commentList(numeric).getByRole('listitem')).toContainText('29/10/22 21:40 PM — admin')
  await expect(commentList(numeric).getByRole('listitem')).toContainText('Import comment')

  await page.reload()
  const reloaded = card(page, 'Fix brakes')
  await reloaded.getByText('Details and sprint').click()
  await expect(commentList(reloaded).getByRole('listitem')).toHaveCount(2)
  await expect(commentList(reloaded).getByRole('listitem').nth(1)).toContainText('Second; still one comment')
  await expect(card(page, 'Check tires').locator('h5', { hasText: 'Jira comments' })).toHaveCount(0)
})

test('@smoke reimport replaces Jira comments, keeps them when the column is absent, and clears a blank column', async ({ page }) => {
  const notes = workItem({
    id: 'w-notes',
    title: 'Old brakes',
    description: NOTES,
    acceptanceCriteria: ['Stops safely'],
    sprintId: 's1',
    status: 'ready',
    priority: 'low',
    jiraIssueKey: 'BIKE-53',
    jiraComments: ['Old comment that should be replaced'],
  })
  await seed(page, appData({
    projects: [project('p1', 'Bike calculator')],
    workItems: [notes],
    sprints: [{
      id: 's1',
      projectId: 'p1',
      name: 'Sprint 1',
      goal: 'Ship brakes',
      startDate: '2026-11-16',
      endDate: '2026-11-22',
      state: 'active',
      review: '',
      retro: { wentWell: '', toImprove: '', actions: '' },
    }],
  }))
  await page.goto('/data')

  await uploadCsv(
    page,
    'comments.csv',
    'Summary,Issue key,Comment,Comment\n' +
      'Fix brakes,BIKE-53,01/Jan/24 9:00 AM;;Looks good,"01/Jan/24 9:00 AM;Sam;Second comment"\n',
  )
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await expect(page.getByText('0 to add and 1 to update.')).toBeVisible()
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported comments.csv into Bike calculator. Added 0 and updated 1.')

  const first = (await stored(page))?.workItems.find((item) => item.id === 'w-notes')
  expect(first).toMatchObject({
    title: 'Fix brakes',
    description: NOTES,
    priority: 'low',
    status: 'ready',
    sprintId: 's1',
    acceptanceCriteria: ['Stops safely'],
    jiraComments: [
      '01/Jan/24 9:00 AM\nLooks good',
      '01/Jan/24 9:00 AM — Sam\nSecond comment',
    ],
  })
  expect(JSON.stringify(first?.jiraComments)).not.toContain('Old comment')

  await page.goto('/projects/p1')
  const updated = card(page, 'Fix brakes')
  await updated.getByRole('button', { name: 'Fix brakes', exact: true }).click()
  await expect(updated.getByLabel('Sprint for Fix brakes')).toHaveValue('s1')
  await expect(updated.getByText('Stops safely')).toBeVisible()
  const description = updated.locator('p.item-description')
  await expect(description).toContainText('Keep my notes')
  await expect(description).toContainText('Old text')
  await expect(description).not.toContainText('Looks good')
  await expect(description).not.toContainText('Second comment')
  const comments = commentList(updated)
  await expect(comments.getByRole('listitem')).toHaveCount(2)
  await expect(comments.getByRole('listitem').nth(0)).toContainText('01/Jan/24 9:00 AM')
  await expect(comments.getByRole('listitem').nth(0)).toContainText('Looks good')
  await expect(comments.getByRole('listitem').nth(0)).not.toContainText('Sam')
  await expect(comments.getByRole('listitem').nth(1)).toContainText('01/Jan/24 9:00 AM — Sam')
  await expect(comments.getByRole('listitem').nth(1)).toContainText('Second comment')

  await page.goto('/data')
  await uploadCsv(page, 'shorter.csv', 'Summary,Issue key,Comment\nFix brakes,BIKE-53,"02/Jan/24 9:00 AM;Sam;Shorter"\n')
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported shorter.csv into Bike calculator. Added 0 and updated 1.')
  expect((await stored(page))?.workItems.find((item) => item.id === 'w-notes')).toMatchObject({
    description: NOTES,
    jiraComments: ['02/Jan/24 9:00 AM — Sam\nShorter'],
  })

  await uploadCsv(page, 'no-comment-column.csv', 'Summary,Issue key\nFix brakes,BIKE-53\n')
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported no-comment-column.csv into Bike calculator. Added 0 and updated 1.')
  expect((await stored(page))?.workItems.find((item) => item.id === 'w-notes')).toMatchObject({
    description: NOTES,
    jiraComments: ['02/Jan/24 9:00 AM — Sam\nShorter'],
  })

  await uploadCsv(page, 'blank-comment.csv', 'Summary,Issue key,Comment\nFix brakes,BIKE-53,\n')
  await page.getByLabel('Destination project').selectOption({ label: 'Bike calculator' })
  await page.getByRole('button', { name: 'Import Jira issues' }).click()
  await expect(page.getByRole('status')).toHaveText('Imported blank-comment.csv into Bike calculator. Added 0 and updated 1.')
  const cleared = (await stored(page))?.workItems.find((item) => item.id === 'w-notes')
  expect(cleared).toMatchObject({
    description: NOTES,
    acceptanceCriteria: ['Stops safely'],
    sprintId: 's1',
    jiraComments: [],
  })

  await page.goto('/projects/p1')
  const afterClear = card(page, 'Fix brakes')
  await afterClear.getByRole('button', { name: 'Fix brakes', exact: true }).click()
  await expect(afterClear.locator('h5', { hasText: 'Jira comments' })).toHaveCount(0)
  await expect(afterClear.locator('p.item-description')).toContainText('Keep my notes')
  await expect(afterClear.locator('p.item-description')).toContainText('Old text')
  await expect(afterClear.getByText('Stops safely')).toBeVisible()
  await expect(afterClear.getByText('Shorter')).toHaveCount(0)
})

test('a saved blank Jira comment is refused and left untouched', async ({ page }) => {
  const blank = workItem({
    title: 'Fix brakes',
    description: NOTES,
    jiraIssueKey: 'BIKE-53',
    jiraComments: [''],
  })
  const raw = await seed(page, appData({
    projects: [project('p1', 'Bike calculator')],
    workItems: [blank],
  }))
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText("Your saved data couldn't be read")
  await expect(page.getByRole('heading', { name: 'Fix brakes' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Bike calculator' })).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('sprintlab:data'))).toBe(raw)
})
