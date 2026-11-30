import { describe, expect, it } from 'vitest'
import type { StoryDocument } from '../domain/storyExport'
import { storyPdfBlob, storyPdfDefinition, unprintableCharacters } from './storyPdf'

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

describe('unprintableCharacters', () => {
  const withText = (description: string): StoryDocument => ({ ...story, details: [], comments: [], criteria: [], description })

  it('allows what Roboto draws: accented Latin, Greek, Cyrillic, Vietnamese, punctuation, line breaks', () => {
    expect(unprintableCharacters(withText('Café Ωmega Иван Tiếng Việt “quoted” — 50% € • …\n\tnext'))).toEqual([])
  })

  it('lists each character the font lacks once, as the reader sees it', () => {
    expect(unprintableCharacters(withText('登录 登 🚀 🇺🇸 → ✓ ☐ مرحبا'))).toEqual(['登', '录', '🚀', '🇺🇸', '→', '✓', '☐', 'م', 'ر', 'ح', 'ب', 'ا'])
  })

  it('still works, per code point, in browsers without Intl.Segmenter', () => {
    const segmenter = Intl.Segmenter
    try {
      Object.defineProperty(Intl, 'Segmenter', { value: undefined, configurable: true, writable: true })
      expect(unprintableCharacters(withText('Café 登 ✓'))).toEqual(['登', '✓'])
    } finally {
      Object.defineProperty(Intl, 'Segmenter', { value: segmenter, configurable: true, writable: true })
    }
  })

  it('checks every part of the story', () => {
    expect(unprintableCharacters({ ...story, heading: '[K] 一', details: [['Assignee', '二']], criteria: ['三'], comments: ['四'] })).toEqual(['一', '二', '三', '四'])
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
