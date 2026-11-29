import type { Assignee, WorkItem } from './types'
import { PRIORITY_LABELS, STATUS_LABELS, TYPE_LABELS } from './workItem'

/**
 * Longest slug for each filename part, in UTF-8 bytes, so the whole name stays under 160 bytes,
 * well inside the 255-byte limit common filesystems put on one filename, even for CJK text.
 */
const MAX_ASSIGNEE_BYTES = 40
const MAX_TICKET_BYTES = 24
const MAX_TITLE_BYTES = 80

/** CommonMark line endings: CRLF, a bare CR or LF. */
const LINE_BREAK = /\r\n|\r|\n/

/**
 * Lowercase letters (any script, accents removed), digits and single dashes,
 * e.g. "Café: Fix login!" -> "cafe-fix-login", "李雷" -> "李雷".
 * A slug longer than `maxBytes` (UTF-8) is cut at the last word boundary that fits.
 */
export function slugify(text: string, maxBytes = Infinity): string {
  const slug = text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
  const encoder = new TextEncoder()
  if (encoder.encode(slug).length <= maxBytes) return slug
  let cut = ''
  let size = 0
  for (const char of slug) {
    size += encoder.encode(char).length
    if (size > maxBytes) break
    cut += char
  }
  // Prefer ending on a whole word when the cut falls inside one.
  const boundary = cut.lastIndexOf('-')
  if (slug[cut.length] !== '-' && boundary > 0) cut = cut.slice(0, boundary)
  return cut.replace(/-+$/, '')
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
  const assignee = slugify(assigneeName, MAX_ASSIGNEE_BYTES) || 'unassigned'
  const ticket = slugify(storyTicket(item), MAX_TICKET_BYTES)
  const title = slugify(item.title, MAX_TITLE_BYTES) || item.type
  return `sprintlab-${assignee}-${ticket}-${title}.md`
}

/** One line of user text: line breaks become spaces and "<" is escaped, so it can't start HTML or a comment. */
function inlineText(text: string): string {
  return text.replace(/\s*(?:\r\n|\r|\n)\s*/g, ' ').replaceAll('<', '&lt;')
}

/**
 * User text as Markdown that can't swallow the sections after it (pasted Jira text often breaks
 * these rules). Outside code, "<" is escaped so no HTML or comment can hide later content. A code
 * fence left open is closed, as CommonMark requires, with the same character and at least the
 * opening length; `indent` places that closing fence inside a list item.
 */
function containedMarkdown(text: string, indent = ''): string {
  let open: string | null = null
  const lines = text.split(LINE_BREAK).map((line) => {
    const marker = fenceMarker(line.slice(indent.length))
    if (open === null) {
      if (marker) open = marker
      else return line.replaceAll('<', '&lt;')
    } else if (marker && marker[0] === open[0] && marker.length >= open.length && line.trim() === marker) {
      open = null
    }
    return line
  })
  if (open !== null) lines.push(indent + open)
  return lines.join('\n')
}

/** The fence run that opens or closes a code block, e.g. "````"; a backtick fence can't have a backtick after it. */
function fenceMarker(line: string): string | undefined {
  const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
  if (!match || (match[1][0] === '`' && match[2].includes('`'))) return undefined
  return match[1]
}

/** One checklist entry. Continuation lines are indented so they stay inside the item's checkbox. */
function checklistItem(criterion: string): string {
  const [first, ...rest] = criterion.trim().split(LINE_BREAK)
  return containedMarkdown([`- [ ] ${first}`, ...rest.map((line) => (line.trim() ? `  ${line}` : ''))].join('\n'), '  ')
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
    `# ${inlineText(item.title)}`,
    '',
    `- Ticket: ${inlineText(storyTicket(item))}`,
    `- Project: ${inlineText(projectName)}`,
    `- Type: ${TYPE_LABELS[item.type]}`,
    `- Status: ${STATUS_LABELS[item.status]}`,
    `- Priority: ${PRIORITY_LABELS[item.priority]}`,
    `- Assignee: ${inlineText(assigneeName)}`,
    `- Sprint: ${sprintName === null ? 'No sprint' : inlineText(sprintName)}`,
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
