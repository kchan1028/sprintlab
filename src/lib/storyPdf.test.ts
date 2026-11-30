import { describe, expect, it } from 'vitest'
import type { StoryDocument } from '../domain/storyExport'
import { storyPdfBlob, storyPdfDefinition } from './storyPdf'

const story: StoryDocument = {
  heading: '[PROJ-12] Fix login',
  dates: 'Created: 1 Nov 2026  Updated: 3 Nov 2026',
  details: [
    ['Type', 'Bug'],
    ['Assignee', 'Иван Петров'],
  ],
  description: 'Users are logged out.',
  criteria: ['Session survives reload'],
  comments: ['Seen on Safari'],
}

const texts = (definition: ReturnType<typeof storyPdfDefinition>) => JSON.stringify(definition.content)

describe('storyPdfDefinition', () => {
  it('leads with the Jira-style heading, dates and a details table', () => {
    const definition = storyPdfDefinition(story)
    expect(definition.info.title).toBe('[PROJ-12] Fix login')
    expect(definition.content[0]).toMatchObject({ text: '[PROJ-12] Fix login', style: 'title' })
    expect(definition.content[1]).toMatchObject({ text: story.dates })
    const table = definition.content[2] as { table: { body: unknown[][] } }
    expect(table.table.body).toEqual([
      [{ text: 'Type', bold: true, fillColor: '#f3f4f6' }, 'Bug'],
      [{ text: 'Assignee', bold: true, fillColor: '#f3f4f6' }, 'Иван Петров'],
    ])
  })

  it('has Description, Acceptance criteria and Comments sections in that order', () => {
    const content = texts(storyPdfDefinition(story))
    const order = ['"Description"', '"Acceptance criteria"', '"Session survives reload"', '"Comments"', '"Seen on Safari"']
    const positions = order.map((text) => content.indexOf(text))
    expect(positions.every((position) => position >= 0)).toBe(true)
    expect([...positions].sort((a, b) => a - b)).toEqual(positions)
  })

  it('leaves out Comments when there are none and says when criteria are missing', () => {
    const content = texts(storyPdfDefinition({ ...story, criteria: [], comments: [] }))
    expect(content).not.toContain('"Comments"')
    expect(content).toContain('No acceptance criteria yet.')
  })

  it('numbers pages in the footer', () => {
    expect(JSON.stringify(storyPdfDefinition(story).footer(2, 3))).toContain('Page 2 of 3')
  })
})

describe('storyPdfBlob', () => {
  it('leaves the story it was given unchanged (pdfmake rewrites its input)', async () => {
    const input: StoryDocument = structuredClone(story)
    await storyPdfBlob(input)
    expect(input).toEqual(story)
  }, 20_000)

  it('produces a real PDF', async () => {
    const blob = await storyPdfBlob(story)
    expect(blob.type).toBe('application/pdf')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
    expect(bytes.length).toBeGreaterThan(1000)
  }, 20_000)
})
