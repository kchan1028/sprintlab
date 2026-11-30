import type { BuiltInStatus, JiraField, Priority } from './types'
import { STATUS_LABELS, emptyWorkItemInput, validateWorkItem, WORK_ITEM_TITLE_MAX, type WorkItemInput } from './workItem'

export interface JiraIssue {
  key: string
  fields: JiraField[]
  input: Pick<WorkItemInput, 'title'> & Partial<Pick<WorkItemInput, 'type' | 'description' | 'priority'>>
  fullSummary?: string
  /** Present when the CSV has Comment columns, including an empty list when every cell is blank. */
  comments?: string[]
  /**
   * Present when the CSV has an Acceptance Criteria column, including an empty list when the cell is blank.
   * Absent when that column is missing, so a reimport leaves criteria written in SprintLab alone.
   */
  acceptanceCriteria?: string[]
  status?: BuiltInStatus
  /** A Jira status name without a matching built-in SprintLab column. */
  customStatusName?: string
  /** A known status name that disagrees with its Status Category; the category decided the column. */
  statusConflict?: { name: string; category: string }
  assignee?: string | null
}

/** Description to store. A Description column replaces it. Comments are stored separately. */
export function jiraImportDescription(issue: JiraIssue, existing = `Jira issue ${issue.key}`): string {
  if (issue.input.description !== undefined) return issue.input.description
  if (!issue.fullSummary || `\n\n${existing}\n\n`.includes(`\n\n${issue.fullSummary}\n\n`)) return existing
  return [existing, issue.fullSummary].filter(Boolean).join('\n\n')
}

type JiraCheck = { ok: true; issues: JiraIssue[] } | { ok: false; message: string }

const priorities = new Map<string, Priority>([
  ['lowest', 'low'], ['low', 'low'], ['minor', 'low'], ['trivial', 'low'],
  ['high', 'high'], ['major', 'high'],
  ['highest', 'critical'], ['critical', 'critical'], ['blocker', 'critical'],
])

/** Common Jira status names (default workflows and widely used custom ones), compared lowercase. */
const statuses = new Map<string, BuiltInStatus>([
  ...(['to do', 'todo', 'open', 'new', 'backlog', 'reopened', 'on hold'] as const).map((name) => [name, 'backlog'] as const),
  ...(['ready', 'selected for development', 'ready for development', 'ready for dev', 'approved'] as const).map((name) => [name, 'ready'] as const),
  ...(['in progress', 'in development', 'in dev', 'doing', 'blocked'] as const).map((name) => [name, 'in_progress'] as const),
  ...(['in review', 'review', 'code review', 'in code review', 'under review', 'peer review', 'qa', 'in qa', 'ready for qa', 'testing', 'in testing', 'ready for review'] as const).map((name) => [name, 'review'] as const),
  ...(['done', 'resolved', 'closed', 'complete', 'completed', 'released', 'deployed', "won't do", 'won’t do', 'cancelled', 'canceled'] as const).map((name) => [name, 'done'] as const),
])

const builtInNames = new Set(Object.values(STATUS_LABELS).map((name) => name.toLowerCase()))

/** Jira puts every status, custom ones included, in one of three categories, exported as "Status Category". */
const statusCategories = new Map<string, BuiltInStatus>([
  ['to do', 'backlog'],
  ['in progress', 'in_progress'],
  ['done', 'done'],
])

/** SprintLab columns that refine each category, e.g. Review is a kind of In Progress. */
const columnsInCategory: Record<BuiltInStatus, BuiltInStatus> = {
  backlog: 'backlog',
  ready: 'backlog',
  in_progress: 'in_progress',
  review: 'in_progress',
  done: 'done',
}

/**
 * SprintLab status for a Jira status. The Status Category is the workflow's own answer, so it wins;
 * a known name only refines it within the same category (Code Review within In Progress). Without
 * a category the name decides, and an unknown name with no category becomes Backlog, flagged.
 */
export function jiraStatus(name: string, category = ''): { status: BuiltInStatus; known: boolean; conflict: boolean } {
  const byName = statuses.get(name.trim().toLowerCase())
  const byCategory = statusCategories.get(category.trim().toLowerCase())
  if (byCategory) {
    const agrees = byName !== undefined && columnsInCategory[byName] === byCategory
    return { status: agrees ? byName : byCategory, known: true, conflict: byName !== undefined && !agrees }
  }
  if (byName) return { status: byName, known: true, conflict: false }
  return { status: 'backlog', known: !name.trim(), conflict: false }
}

/** Jira writes each comment as `created;author;body`. The body may contain semicolons. */
const jiraCommentTime = /^\d{1,4}[/.-][A-Za-z0-9]{1,9}[/.-]\d{1,4}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?(?: ?[AP]M)?)?$/i

/** `Acceptance Criteria` or Jira’s `Custom field (Acceptance Criteria)`, with an optional field id. */
const jiraCriteriaColumn = /^acceptance criteria$|^custom field \(acceptance criteria\)(?:\s*\[[^\]]+\])?$/

const jiraCriterionMarker = /^(?:[*#]+|[-+•]|\d{1,3}[.)])\s+(?:(?:\[[ xX]\])(?:\s+|$))?(.*)$/
const jiraBareMarker = /^(?:[*#]+|[-+•]|\d{1,3}[.)])$/

/** One criterion per line. Jira list markers (`*`, `#`, nested runs) and checklist boxes are labels, not part of the criterion. An empty marker is dropped. An indented line continues only the list item directly above it. */
function jiraAcceptanceCriteria(cells: readonly string[]): string[] {
  return cells.flatMap(criteriaInCell)
}

type CriterionLine =
  | { boundary: true }
  | { boundary: false; item: boolean; indent: boolean; text: string }

function criteriaInCell(cell: string): string[] {
  const parsed: CriterionLine[] = []
  for (const line of cell.split(/\r\n|\n|\r/)) {
    if (!line.trim()) {
      parsed.push({ boundary: true })
      continue
    }
    const match = jiraCriterionMarker.exec(line.trimStart())
    const text = (match ? match[1] : line.trim()).trim()
    if ((match && !text) || jiraBareMarker.test(line.trim())) {
      parsed.push({ boundary: true })
      continue
    }
    if (!text) continue
    parsed.push({ boundary: false, item: match !== null, indent: /^\s/.test(line), text })
  }
  if (!parsed.some((line) => !line.boundary && line.item)) {
    return parsed.flatMap((line) => line.boundary ? [] : [line.text])
  }
  const criteria: string[] = []
  let openList = false
  for (const line of parsed) {
    if (line.boundary) { openList = false; continue }
    if (line.item) { criteria.push(line.text); openList = true; continue }
    if (openList && line.indent) criteria[criteria.length - 1] += ` ${line.text}`
    else { criteria.push(line.text); openList = false }
  }
  return criteria
}

function formatJiraComment(raw: string): string {
  const text = raw.trim()
  const authorAt = text.indexOf(';')
  const bodyAt = text.indexOf(';', authorAt + 1)
  if (authorAt <= 0 || bodyAt < 0) return text
  const when = text.slice(0, authorAt).trim()
  const author = text.slice(authorAt + 1, bodyAt).trim()
  const body = text.slice(bodyAt + 1).trim()
  if (!jiraCommentTime.test(when) || !body) return text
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
  const criteria = columns.flatMap((name, index) => jiraCriteriaColumn.test(name) ? [index] : [])
  const issueType = columns.indexOf('issue type')
  const priority = columns.indexOf('priority')
  const status = columns.indexOf('status')
  const statusCategory = columns.indexOf('status category')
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
    const commentText = comments.length
      ? comments.map((column) => formatJiraComment(row[column] ?? '')).filter(Boolean)
      : undefined
    const criteriaText = criteria.length
      ? jiraAcceptanceCriteria(criteria.map((column) => row[column] ?? ''))
      : undefined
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
    const statusName = status < 0 ? '' : row[status].trim()
    const needsCustomStatus = statusName && !builtInNames.has(statusName.toLowerCase())
    const mapped = status < 0 && statusCategory < 0 ? undefined : jiraStatus(statusName, statusCategory < 0 ? '' : row[statusCategory])
    issues.push({
      key: normalizedKey,
      fields: header.map((name, column) => ({ name, value: row[column] })),
      ...(shortenTitle && description < 0 ? { fullSummary } : {}),
      ...(commentText !== undefined && { comments: commentText }),
      ...(criteriaText !== undefined && { acceptanceCriteria: criteriaText }),
      ...(assignee >= 0 && { assignee: row[assignee].trim() || null }),
      input,
      status: mapped?.status,
      ...(needsCustomStatus && { customStatusName: statusName }),
      ...(!needsCustomStatus && mapped?.conflict && { statusConflict: { name: statusName.trim(), category: row[statusCategory].trim() } }),
    })
  }
  return { ok: true, issues }
}
