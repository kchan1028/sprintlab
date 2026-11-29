import type { Assignee, WorkItem } from './types'
import { PRIORITY_LABELS, STATUS_LABELS, TYPE_LABELS } from './workItem'

/** Longest slug for each filename part, so the whole name stays under about 120 characters. */
const MAX_ASSIGNEE = 30
const MAX_TICKET = 20
const MAX_TITLE = 50

/**
 * Lowercase letters (any script, accents removed), digits and single dashes,
 * e.g. "Café: Fix login!" -> "cafe-fix-login", "李雷" -> "李雷".
 * Text longer than `max` is cut at the last word boundary that fits.
 */
export function slugify(text: string, max = Infinity): string {
  const slug = text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
  if (slug.length <= max) return slug
  const cut = slug.slice(0, max + 1)
  const boundary = cut.lastIndexOf('-')
  return (boundary > 0 ? cut.slice(0, boundary) : slug.slice(0, max)).replace(/-+$/, '')
}

/** The Jira key when the story came from Jira, otherwise the first 8 characters of its id. */
export function storyTicket(item: WorkItem): string {
  return item.jiraIssueKey ?? item.id.slice(0, 8)
}

/** The SprintLab assignee's name, else the Jira assignee, else "Unassigned". */
export function storyAssigneeName(item: WorkItem, assignees: Pick<Assignee, 'id' | 'name'>[]): string {
  const local = item.assigneeId ? assignees.find((person) => person.id === item.assigneeId)?.name : undefined
  return local ?? item.jiraAssignee ?? 'Unassigned'
}

/** sprintlab-<assignee>-<ticket>-<title>.md, e.g. sprintlab-alex-kim-proj-12-fix-login.md */
export function storyExportFilename(item: WorkItem, assigneeName: string): string {
  const assignee = slugify(assigneeName, MAX_ASSIGNEE) || 'unassigned'
  const ticket = slugify(storyTicket(item), MAX_TICKET)
  const title = slugify(item.title, MAX_TITLE) || item.type
  return `sprintlab-${assignee}-${ticket}-${title}.md`
}

/**
 * Free text as Markdown that can't swallow the sections after it: a code fence or HTML comment
 * left open (easy in pasted Jira text) is closed at the end.
 */
function containedMarkdown(text: string): string {
  let result = text
  const fences = result.split(/\r?\n/).filter((line) => /^ {0,3}(```|~~~)/.test(line))
  if (fences.length % 2 === 1) result += `\n${fences[fences.length - 1].trim().slice(0, 3)}`
  if (result.split('<!--').length > result.split('-->').length) result += ' -->'
  return result
}

/** One checklist entry. Continuation lines are indented so they stay inside the item's checkbox. */
function checklistItem(criterion: string): string {
  const [first, ...rest] = criterion.trim().split(/\r?\n/)
  return containedMarkdown([`- [ ] ${first}`, ...rest.map((line) => (line.trim() ? `  ${line}` : ''))].join('\n'))
}

interface StoryContext {
  assigneeName: string
  projectName: string
  sprintName: string | null
}

/** A readable Markdown copy of one story, for pasting into a ticket, doc or PR. */
export function storyToMarkdown(item: WorkItem, { assigneeName, projectName, sprintName }: StoryContext): string {
  const criteria = item.acceptanceCriteria.length
    ? item.acceptanceCriteria.map(checklistItem)
    : ['No acceptance criteria yet.']
  return [
    `# ${item.title.replace(/\s*\n\s*/g, ' ')}`,
    '',
    `- Ticket: ${storyTicket(item)}`,
    `- Project: ${projectName}`,
    `- Type: ${TYPE_LABELS[item.type]}`,
    `- Status: ${STATUS_LABELS[item.status]}`,
    `- Priority: ${PRIORITY_LABELS[item.priority]}`,
    `- Assignee: ${assigneeName}`,
    `- Sprint: ${sprintName ?? 'No sprint'}`,
    '',
    '## Description',
    '',
    containedMarkdown(item.description.trim()) || 'No description.',
    '',
    '## Acceptance criteria',
    '',
    ...criteria,
    '',
  ].join('\n')
}
