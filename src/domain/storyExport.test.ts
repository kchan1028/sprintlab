import { describe, expect, it } from 'vitest'
import type { WorkItem } from './types'
import {
  formatStoryDate,
  slugify,
  storyAssigneeName,
  storyDocument,
  storyExportFilename,
  storyTicket,
  unprintableCharacters,
} from './storyExport'

const item = (overrides: Partial<WorkItem> = {}): WorkItem => ({
  id: '3f9a2c1b-7d4e-4a1f-9b2c-1234567890ab',
  projectId: 'p1',
  type: 'story',
  title: 'Add dark mode',
  description: '',
  priority: 'medium',
  acceptanceCriteria: [],
  status: 'backlog',
  sprintId: null,
  createdAt: '2026-11-29T10:00:00.000Z',
  updatedAt: '2026-11-29T10:00:00.000Z',
  ...overrides,
})

describe('slugify', () => {
  it.each([
    ['Fix login', 'fix-login'],
    ['  Café: émigré’s “quotes” & <tags>!  ', 'cafe-emigre-s-quotes-tags'],
    ['PROJ-12', 'proj-12'],
    ['a---b___c', 'a-b-c'],
    ['🚀', ''],
    ['李雷', '李雷'],
    ['Ångström Øre', 'angstrom-øre'],
    ['Иван Петров', 'иван-петров'],
  ])('%j becomes %j', (text, slug) => {
    expect(slugify(text)).toBe(slug)
  })

  it('cuts long text at a word boundary without a trailing dash', () => {
    const slug = slugify('word '.repeat(30), 40)
    expect(slug.length).toBeLessThanOrEqual(40)
    expect(slug).not.toMatch(/-$/)
    expect(slug).toMatch(/^word(-word)*$/)
  })
})

describe('storyTicket', () => {
  it('uses the Jira key when the story has one', () => {
    expect(storyTicket(item({ jiraIssueKey: 'PROJ-12' }))).toBe('PROJ-12')
  })

  it('falls back to the first 8 characters of the id', () => {
    expect(storyTicket(item())).toBe('3f9a2c1b')
    expect(storyTicket(item({ id: 'abc-def-123' }))).toBe('abc-def-')
  })

  it('slugs a short id that contains punctuation in the filename', () => {
    expect(storyExportFilename(item({ id: 'abc-def-123' }), 'Unassigned')).toBe('unassigned-abc-def-add-dark-mode.pdf')
  })
})

describe('storyAssigneeName', () => {
  const people = [{ id: 'a1', name: 'Alex Kim' }]

  it('prefers the SprintLab assignee, then the Jira assignee, then unassigned', () => {
    expect(storyAssigneeName(item({ assigneeId: 'a1', jiraAssignee: 'Sam' }), people)).toBe('Alex Kim')
    expect(storyAssigneeName(item({ jiraAssignee: 'Sam Lee' }), people)).toBe('Sam Lee')
    expect(storyAssigneeName(item({ jiraAssignee: null }), people)).toBe('Unassigned')
    expect(storyAssigneeName(item(), people)).toBe('Unassigned')
  })

  it('treats an assignee id with no matching person as unassigned', () => {
    expect(storyAssigneeName(item({ assigneeId: 'gone' }), people)).toBe('Unassigned')
  })
})

describe('storyExportFilename', () => {
  it('follows assignee-ticket-title.pdf with no app prefix', () => {
    expect(storyExportFilename(item({ jiraIssueKey: 'PROJ-12', title: 'Fix login' }), 'Alex Kim')).toBe(
      'alex-kim-proj-12-fix-login.pdf',
    )
    expect(storyExportFilename(item(), 'Unassigned')).toBe('unassigned-3f9a2c1b-add-dark-mode.pdf')
  })

  it('keeps a non-Latin assignee name instead of calling the item unassigned', () => {
    expect(storyExportFilename(item(), '李雷')).toBe('李雷-3f9a2c1b-add-dark-mode.pdf')
  })

  it('keeps every part when a name or title has no letters or digits', () => {
    expect(storyExportFilename(item({ title: '🚀🚀' }), '✨')).toBe('unassigned-3f9a2c1b-story.pdf')
  })

  const utf8Bytes = (text: string) => new TextEncoder().encode(text).length

  it('stays a safe, bounded filename for a 120-character title', () => {
    const name = storyExportFilename(item({ title: 'Long title '.repeat(11) }), 'A'.repeat(80))
    expect(name).toMatch(/^[a-z0-9-]+\.pdf$/)
    expect(utf8Bytes(name)).toBeLessThanOrEqual(160)
  })

  it('caps CJK names and titles by bytes, well under the 255-byte filename limit', () => {
    const name = storyExportFilename(item({ jiraIssueKey: 'PROJ-1', title: '登'.repeat(120) }), '李'.repeat(30))
    expect(utf8Bytes(name)).toBeLessThanOrEqual(160)
    expect(name).toMatch(/^李+-proj-1-登+\.pdf$/u)
  })
})

describe('formatStoryDate', () => {
  it('shows the day in the given time zone, as the viewer would see it', () => {
    expect(formatStoryDate('2026-11-30T00:08:00.000Z', 'UTC')).toBe('30 Nov 2026')
    expect(formatStoryDate('2026-11-30T00:08:00.000Z', 'America/Los_Angeles')).toBe('29 Nov 2026')
  })

  it('returns an unreadable timestamp unchanged', () => {
    expect(formatStoryDate('not a date')).toBe('not a date')
  })
})

describe('storyDocument', () => {
  const context = { assigneeName: 'Alex Kim', projectName: 'SprintLab', sprintName: 'Sprint 3', timeZone: 'UTC' }

  it('lays the story out like a Jira issue export', () => {
    const story = storyDocument(
      item({
        jiraIssueKey: 'PROJ-12',
        type: 'bug',
        title: 'Fix login',
        status: 'in_progress',
        priority: 'high',
        description: '  Users are logged out.  ',
        acceptanceCriteria: ['Session survives reload'],
        jiraComments: ['Seen on Safari'],
        updatedAt: '2026-11-03T08:00:00.000Z',
      }),
      context,
    )
    expect(story).toEqual({
      heading: '[PROJ-12] Fix login',
      dates: 'Created: 29 Nov 2026  Updated: 3 Nov 2026',
      details: [
        ['Type', 'Bug'],
        ['Status', 'In Progress'],
        ['Priority', 'High'],
        ['Assignee', 'Alex Kim'],
        ['Sprint', 'Sprint 3'],
        ['Project', 'SprintLab'],
      ],
      description: 'Users are logged out.',
      criteria: ['Session survives reload'],
      comments: ['Seen on Safari'],
    })
  })

  it('copies lists, so changing the document cannot change the stored story', () => {
    const stored = item({ acceptanceCriteria: ['A'], jiraComments: ['C'] })
    const story = storyDocument(stored, context)
    story.criteria.push('changed')
    story.comments.push('changed')
    expect(stored.acceptanceCriteria).toEqual(['A'])
    expect(stored.jiraComments).toEqual(['C'])
  })

  it('fills in empty parts and keeps the heading on one line', () => {
    const story = storyDocument(item({ title: 'Two\r\nlines\rhere' }), { ...context, sprintName: null })
    expect(story.heading).toBe('[3f9a2c1b] Two lines here')
    expect(story.details).toContainEqual(['Sprint', 'None'])
    expect(story.description).toBe('No description.')
    expect(story.criteria).toEqual([])
    expect(story.comments).toEqual([])
  })
})

describe('unprintableCharacters', () => {
  const context = { assigneeName: 'Unassigned', projectName: 'P', sprintName: null }

  it('allows Latin with accents, Greek, Cyrillic, Vietnamese and punctuation', () => {
    const story = storyDocument(item({ title: 'Café Ωmega Иван Tiếng “quoted” — 50%' }), context)
    expect(unprintableCharacters(story)).toEqual([])
  })

  it('lists each CJK, Arabic or emoji character once, from any part of the story', () => {
    const story = storyDocument(item({ title: '登录 🚀', description: 'مرحبا', acceptanceCriteria: ['登'] }), {
      ...context,
      assigneeName: '李雷',
    })
    expect(unprintableCharacters(story)).toEqual(['登', '录', '🚀', '李', '雷', 'م', 'ر', 'ح', 'ب', 'ا'])
  })
})
