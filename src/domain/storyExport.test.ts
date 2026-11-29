import { describe, expect, it } from 'vitest'
import type { WorkItem } from './types'
import { slugify, storyAssigneeName, storyExportFilename, storyTicket, storyToMarkdown } from './storyExport'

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
    expect(storyExportFilename(item({ id: 'abc-def-123' }), 'Unassigned')).toBe('sprintlab-unassigned-abc-def-add-dark-mode.md')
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
  it('follows sprintlab-assignee-ticket-title.md', () => {
    expect(storyExportFilename(item({ jiraIssueKey: 'PROJ-12', title: 'Fix login' }), 'Alex Kim')).toBe(
      'sprintlab-alex-kim-proj-12-fix-login.md',
    )
    expect(storyExportFilename(item(), 'Unassigned')).toBe('sprintlab-unassigned-3f9a2c1b-add-dark-mode.md')
  })

  it('keeps a non-Latin assignee name instead of calling the item unassigned', () => {
    expect(storyExportFilename(item(), '李雷')).toBe('sprintlab-李雷-3f9a2c1b-add-dark-mode.md')
  })

  it('keeps every part when a name or title has no letters or digits', () => {
    expect(storyExportFilename(item({ title: '🚀🚀' }), '✨')).toBe('sprintlab-unassigned-3f9a2c1b-story.md')
  })

  const utf8Bytes = (text: string) => new TextEncoder().encode(text).length

  it('stays a safe, bounded filename for a 120-character title', () => {
    const name = storyExportFilename(item({ title: 'Long title '.repeat(11) }), 'A'.repeat(80))
    expect(name).toMatch(/^sprintlab-[a-z0-9-]+\.md$/)
    expect(utf8Bytes(name)).toBeLessThanOrEqual(160)
  })

  it('caps CJK names and titles by bytes, well under the 255-byte filename limit', () => {
    const name = storyExportFilename(item({ jiraIssueKey: 'PROJ-1', title: '登'.repeat(120) }), '李'.repeat(30))
    expect(utf8Bytes(name)).toBeLessThanOrEqual(160)
    expect(name).toMatch(/^sprintlab-李+-proj-1-登+\.md$/u)
  })
})

describe('storyToMarkdown', () => {
  it('writes the story with its fields, description and criteria checklist', () => {
    const md = storyToMarkdown(
      item({
        jiraIssueKey: 'PROJ-12',
        type: 'bug',
        title: 'Fix login',
        status: 'in_progress',
        priority: 'high',
        description: 'Users are logged out.\n\nSteps below.',
        acceptanceCriteria: ['Session survives reload', 'Error shown on failure'],
      }),
      { assigneeName: 'Alex Kim', projectName: 'SprintLab', sprintName: 'Sprint 3' },
    )
    expect(md).toBe(
      [
        '# Fix login',
        '',
        '- Ticket: PROJ-12',
        '- Project: SprintLab',
        '- Type: Bug',
        '- Status: In Progress',
        '- Priority: High',
        '- Assignee: Alex Kim',
        '- Sprint: Sprint 3',
        '',
        '## Description',
        '',
        'Users are logged out.\n\nSteps below.',
        '',
        '## Acceptance criteria',
        '',
        '- [ ] Session survives reload',
        '- [ ] Error shown on failure',
        '',
      ].join('\n'),
    )
  })

  it('says so when there is no sprint, description or criteria', () => {
    const md = storyToMarkdown(item(), { assigneeName: 'Unassigned', projectName: 'SprintLab', sprintName: null })
    expect(md).toContain('- Sprint: No sprint')
    expect(md).toContain('## Description\n\nNo description.')
    expect(md).toContain('## Acceptance criteria\n\nNo acceptance criteria yet.')
  })

  it('keeps multi-line criteria inside their checklist item', () => {
    const md = storyToMarkdown(item({ acceptanceCriteria: ['Shows an error\n\nWith a retry\n- not a new item', 'Second'] }), {
      assigneeName: 'Unassigned',
      projectName: 'P',
      sprintName: null,
    })
    expect(md).toContain('- [ ] Shows an error\n\n  With a retry\n  - not a new item\n- [ ] Second\n')
  })

  it.each([
    ['an unclosed code fence', 'Run:\n```sh\nnpm test', 'Run:\n```sh\nnpm test\n```\n\n## Acceptance criteria'],
    ['an unclosed tilde fence', '~~~\nlog', '~~~\nlog\n~~~\n\n## Acceptance criteria'],
    ['an unclosed four-backtick fence', '````md\n```\ninner', '````md\n```\ninner\n````\n\n## Acceptance criteria'],
    ['an unclosed HTML comment', 'Note <!-- hidden', 'Note &lt;!-- hidden\n\n## Acceptance criteria'],
  ])('closes %s so the criteria still render', (_, description, expected) => {
    const md = storyToMarkdown(item({ description }), { assigneeName: 'Unassigned', projectName: 'P', sprintName: null })
    expect(md).toContain(expected)
  })

  it('leaves "<" inside code alone, since escaping there would show "&lt;"', () => {
    const md = storyToMarkdown(item({ description: '```\na <b> c\n```\n<i>x</i>' }), { assigneeName: 'Unassigned', projectName: 'P', sprintName: null })
    expect(md).toContain('```\na <b> c\n```\n&lt;i>x&lt;/i>')
  })

  it('escapes HTML in the title and names so it cannot hide the rest of the file', () => {
    const md = storyToMarkdown(item({ title: 'Fix login <!-- follow-up' }), {
      assigneeName: '<b>Alex',
      projectName: 'P <!--',
      sprintName: 'S<1>',
    })
    expect(md).toMatch(/^# Fix login &lt;!-- follow-up\n/)
    expect(md).toContain('- Project: P &lt;!--')
    expect(md).toContain('- Assignee: &lt;b>Alex')
    expect(md).toContain('- Sprint: S&lt;1>')
    expect(md).toContain('## Acceptance criteria')
  })

  it('closes a fence left open in a criterion inside its list item', () => {
    const md = storyToMarkdown(item({ acceptanceCriteria: ['Runs\n```\nnpm test', 'Second'] }), { assigneeName: 'Unassigned', projectName: 'P', sprintName: null })
    expect(md).toContain('- [ ] Runs\n  ```\n  npm test\n  ```\n- [ ] Second')
  })

  it('does not treat a backtick run followed by another backtick as a fence', () => {
    const md = storyToMarkdown(item({ description: '``` not `a fence`\nNote <!-- hidden' }), { assigneeName: 'Unassigned', projectName: 'P', sprintName: null })
    expect(md).toContain('``` not `a fence`\nNote &lt;!-- hidden\n\n## Acceptance criteria')
  })

  it('treats a bare carriage return as a line break', () => {
    const md = storyToMarkdown(item({ title: 'One\rTwo', acceptanceCriteria: ['A\rB'] }), { assigneeName: 'Al\rex', projectName: 'P', sprintName: null })
    expect(md).toMatch(/^# One Two\n/)
    expect(md).toContain('- Assignee: Al ex')
    expect(md).toContain('- [ ] A\n  B')
  })

  it('leaves a description with balanced fences unchanged', () => {
    const description = '```\ncode\n```\nAfter'
    const md = storyToMarkdown(item({ description }), { assigneeName: 'Unassigned', projectName: 'P', sprintName: null })
    expect(md).toContain(`## Description\n\n${description}\n\n## Acceptance criteria`)
  })

  it('keeps a one-line title even if it contains line breaks', () => {
    expect(storyToMarkdown(item({ title: 'Two\nlines' }), { assigneeName: 'Unassigned', projectName: 'P', sprintName: null }))
      .toMatch(/^# Two lines\n/)
  })
})
