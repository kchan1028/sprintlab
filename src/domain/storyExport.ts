import type { Assignee, WorkItem } from './types'
import { PRIORITY_LABELS, STATUS_LABELS, TYPE_LABELS } from './workItem'

/**
 * Longest slug for each filename part, in UTF-8 bytes, so the whole name stays under 160 bytes,
 * well inside the 255-byte limit common filesystems put on one filename, even for CJK text.
 */
const MAX_ASSIGNEE_BYTES = 40
const MAX_TICKET_BYTES = 24
const MAX_TITLE_BYTES = 80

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

/** <assignee>-<ticket>-<title>.pdf, e.g. alex-kim-proj-12-fix-login.pdf */
export function storyExportFilename(item: WorkItem, assigneeName: string): string {
  const assignee = slugify(assigneeName, MAX_ASSIGNEE_BYTES) || 'unassigned'
  const ticket = slugify(storyTicket(item), MAX_TICKET_BYTES)
  const title = slugify(item.title, MAX_TITLE_BYTES) || item.type
  return `${assignee}-${ticket}-${title}.pdf`
}

/** "2026-11-01T09:30:00.000Z" -> "1 Nov 2026", in the viewer's time zone like Jira (tests pass one). */
export function formatStoryDate(timestamp: string, timeZone?: string): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return timestamp
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone })
}

/** Everything the exported PDF shows, laid out like a Jira issue export. Rendering lives in src/lib/storyPdf.ts. */
export interface StoryDocument {
  /** "[PROJ-12] Fix login" */
  heading: string
  /** "Created: 1 Nov 2026  Updated: 3 Nov 2026" */
  dates: string
  /** Label and value rows for the details table, in Jira's order. */
  details: [label: string, value: string][]
  description: string
  criteria: string[]
  comments: string[]
}

interface StoryContext {
  assigneeName: string
  projectName: string
  sprintName: string | null
  /** Defaults to the viewer's time zone. */
  timeZone?: string
}

export function storyDocument(item: WorkItem, { assigneeName, projectName, sprintName, timeZone }: StoryContext): StoryDocument {
  return {
    heading: `[${storyTicket(item)}] ${item.title.replace(/\s*(?:\r\n|\r|\n)\s*/g, ' ')}`,
    dates: `Created: ${formatStoryDate(item.createdAt, timeZone)}  Updated: ${formatStoryDate(item.updatedAt, timeZone)}`,
    details: [
      ['Type', TYPE_LABELS[item.type]],
      ['Status', STATUS_LABELS[item.status]],
      ['Priority', PRIORITY_LABELS[item.priority]],
      ['Assignee', assigneeName],
      ['Sprint', sprintName ?? 'None'],
      ['Project', projectName],
    ],
    description: item.description.trim() || 'No description.',
    // Copies, so nothing that consumes the document can change the stored story through it.
    criteria: [...item.acceptanceCriteria],
    comments: [...(item.jiraComments ?? [])],
  }
}

/**
 * Characters the PDF's built-in font (Roboto: Latin, Greek, Cyrillic, Vietnamese) can't draw,
 * such as CJK, Arabic or emoji. They would print as blanks, so the export warns about them.
 */
export function unprintableCharacters(document: StoryDocument): string[] {
  const text = [document.heading, ...document.details.flat(), document.description, ...document.criteria, ...document.comments].join('\n')
  const unsupported = /\p{Extended_Pictographic}|[^\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Common}\p{Script=Inherited}]/gu
  return [...new Set(text.match(unsupported) ?? [])]
}
