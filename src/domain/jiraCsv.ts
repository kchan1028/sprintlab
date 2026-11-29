import type { Priority, Status } from './types'
import { emptyWorkItemInput, validateWorkItem, WORK_ITEM_TITLE_MAX, type WorkItemInput } from './workItem'

export interface JiraIssue {
  key: string
  input: Pick<WorkItemInput, 'title'> & Partial<Pick<WorkItemInput, 'type' | 'description' | 'priority'>>
  fullSummary?: string
  /** Set when the CSV has comments and no Description column, so an update can keep the existing description. */
  comments?: string
  status?: Status
  assignee?: string | null
}

const COMMENT_HEADING = 'Jira comments'

/** Drops a previously imported comment section so a later import can replace it. */
function withoutImportedComments(description: string): string {
  const marker = `\n\n${COMMENT_HEADING}\n\n`
  const at = description.indexOf(marker)
  if (at >= 0) return description.slice(0, at)
  return description.startsWith(`${COMMENT_HEADING}\n\n`) ? '' : description
}

/** Description to store. A Description column replaces it. Comments alone replace only the comment section. */
export function jiraImportDescription(issue: JiraIssue, existing = `Jira issue ${issue.key}`): string {
  if (issue.input.description !== undefined) return issue.input.description
  const base = issue.comments ? withoutImportedComments(existing) : existing
  const hasSummary = issue.fullSummary && !`\n\n${base}\n\n`.includes(`\n\n${issue.fullSummary}\n\n`)
  const withSummary = hasSummary ? [base, issue.fullSummary].filter(Boolean).join('\n\n') : base
  if (!issue.comments) return withSummary
  return [withSummary, issue.comments].filter(Boolean).join('\n\n')
}

type JiraCheck = { ok: true; issues: JiraIssue[] } | { ok: false; message: string }

const priorities = new Map<string, Priority>([
  ['lowest', 'low'], ['low', 'low'], ['minor', 'low'], ['trivial', 'low'],
  ['high', 'high'], ['major', 'high'],
  ['highest', 'critical'], ['critical', 'critical'], ['blocker', 'critical'],
])

const statuses = new Map<string, Status>([
  ['ready', 'ready'], ['selected for development', 'ready'],
  ['in progress', 'in_progress'], ['in review', 'review'], ['review', 'review'],
  ['done', 'done'], ['resolved', 'done'], ['closed', 'done'],
])

/** Jira writes each comment as `created;author;body`. The body may contain semicolons. */
function formatJiraComment(raw: string): string {
  const text = raw.trim()
  const authorAt = text.indexOf(';')
  const bodyAt = text.indexOf(';', authorAt + 1)
  if (authorAt <= 0 || bodyAt < 0) return text
  const when = text.slice(0, authorAt).trim()
  const author = text.slice(authorAt + 1, bodyAt).trim()
  const body = text.slice(bodyAt + 1).trim()
  if (!when || !body) return text
  return author ? `${when} — ${author}\n${body}` : `${when}\n${body}`
}

function readCsv(text: string): string[][] | null {
  const rows: string[][] = []
  let row: string[] = []
  // A quoted field may contain line breaks, commas and escaped double quotes.
  const field = /(?:"([^"]*(?:""[^"]*)*)"|([^",\r\n]*))(,|\r\n|\r|\n|(?![\s\S]))/y
  while (true) {
    const match = field.exec(text)
    if (!match) return null
    const [, quoted, unquoted, separator] = match
    row.push(quoted === undefined ? unquoted : quoted.replaceAll('""', '"'))
    if (separator !== ',') {
      if (row.some((value) => value.trim())) rows.push(row)
      row = []
      if (field.lastIndex === text.length) return rows
    }
  }
}

export function checkJiraCsv(text: string): JiraCheck {
  const rows = readCsv(text.replace(/^\uFEFF/, ''))
  if (!rows) return { ok: false, message: 'Check the CSV for unclosed quotes or extra characters after a quoted field.' }

  if (!rows.length) return { ok: false, message: 'The CSV contains no issues.' }
  const [header, ...records] = rows
  const columns = header.map((name) => name.trim().toLowerCase())
  const summary = columns.indexOf('summary')
  const key = columns.indexOf('issue key')
  if (summary < 0 || key < 0) {
    return { ok: false, message: 'The CSV needs Jira’s Summary and Issue key columns. Export CSV (All fields) from Jira.' }
  }
  if (!records.length) return { ok: false, message: 'The CSV contains no issues.' }

  const description = columns.indexOf('description')
  const comments = columns.flatMap((name, index) => name === 'comment' ? [index] : [])
  const issueType = columns.indexOf('issue type')
  const priority = columns.indexOf('priority')
  const status = columns.indexOf('status')
  const assignee = columns.indexOf('assignee')
  const seen = new Set<string>()
  const issues: JiraIssue[] = []
  for (const [index, row] of records.entries()) {
    const issueKey = row[key]?.trim()
    if (row.length !== header.length || !issueKey) {
      return { ok: false, message: `Check issue row ${index + 1} for missing columns or an empty issue key.` }
    }
    const normalizedKey = issueKey.toUpperCase()
    if (seen.has(normalizedKey)) {
      return { ok: false, message: `Issue ${issueKey} appears more than once in the CSV.` }
    }
    seen.add(normalizedKey)
    const fullSummary = row[summary].trim()
    const shortenTitle = fullSummary.length > WORK_ITEM_TITLE_MAX
    const title = shortenTitle
      ? fullSummary.slice(0, WORK_ITEM_TITLE_MAX - 1).replace(/[\uD800-\uDBFF]$/, '').trimEnd() + '…'
      : fullSummary
    const input: JiraIssue['input'] = { title }
    if (issueType >= 0) input.type = row[issueType].trim().toLowerCase() === 'bug' ? 'bug' : 'story'
    const commentText = comments.map((column) => formatJiraComment(row[column] ?? '')).filter(Boolean)
    const commentBlock = commentText.length ? `${COMMENT_HEADING}\n\n${commentText.join('\n\n')}` : ''
    if (description >= 0) {
      input.description = [
        'Jira issue ' + issueKey,
        shortenTitle ? fullSummary : '',
        row[description].trim(),
        commentBlock,
      ].filter(Boolean).join('\n\n')
    }
    if (priority >= 0) input.priority = priorities.get(row[priority].trim().toLowerCase()) ?? 'medium'
    const error = validateWorkItem({ ...emptyWorkItemInput(), ...input }).title
    if (error) return { ok: false, message: `Check the summary for ${issueKey}. ${error}` }
    issues.push({
      key: normalizedKey,
      ...(shortenTitle && description < 0 ? { fullSummary } : {}),
      ...(commentBlock && description < 0 ? { comments: commentBlock } : {}),
      ...(assignee >= 0 && { assignee: row[assignee].trim() || null }),
      input,
      status: status < 0 ? undefined : statuses.get(row[status].trim().toLowerCase()) ?? 'backlog',
    })
  }
  return { ok: true, issues }
}
