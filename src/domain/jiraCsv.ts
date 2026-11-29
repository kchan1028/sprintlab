import type { Priority, Status } from './types'
import { emptyWorkItemInput, validateWorkItem, WORK_ITEM_TITLE_MAX, type WorkItemInput } from './workItem'

export interface JiraIssue {
  key: string
  input: Pick<WorkItemInput, 'title'> & Partial<Pick<WorkItemInput, 'type' | 'description' | 'priority'>>
  fullSummary?: string
  status?: Status
  assignee?: string | null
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
    if (description >= 0) {
      input.description = [
        'Jira issue ' + issueKey,
        shortenTitle ? fullSummary : '',
        row[description].trim(),
      ].filter(Boolean).join('\n\n')
    }
    if (priority >= 0) input.priority = priorities.get(row[priority].trim().toLowerCase()) ?? 'medium'
    const error = validateWorkItem({ ...emptyWorkItemInput(), ...input }).title
    if (error) return { ok: false, message: `Check the summary for ${issueKey}. ${error}` }
    issues.push({
      key: normalizedKey,
      ...(shortenTitle && description < 0 ? { fullSummary } : {}),
      ...(assignee >= 0 && { assignee: row[assignee].trim() || null }),
      input,
      status: status < 0 ? undefined : statuses.get(row[status].trim().toLowerCase()) ?? 'backlog',
    })
  }
  return { ok: true, issues }
}
