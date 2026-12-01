import { sortSprints } from './sprint'
import type { Assignee, Sprint, Timestamp, WorkItem } from './types'

/** Board filter: every item, items in no sprint, or one sprint's items. */
export type SprintFilter = { kind: 'all' } | { kind: 'none' } | { kind: 'sprint'; sprintId: string }

/** Sprints that can receive work: planned or active, in the same project. */
export function assignableSprints(sprints: Sprint[], projectId: string): Sprint[] {
  return sortSprints(sprints.filter((s) => s.projectId === projectId && s.state !== 'completed'))
}

export type AssignResult = { ok: true; item: WorkItem } | { ok: false; reason: string }

/**
 * Puts an item into a sprint, or back in the product backlog with `null`.
 * Returns the same object when nothing changes, so callers can skip the save.
 */
export function assignWorkItem(item: WorkItem, sprint: Sprint | null, now: Timestamp): AssignResult {
  const sprintId = sprint?.id ?? null
  if (item.sprintId === sprintId) return { ok: true, item }
  if (sprint && sprint.projectId !== item.projectId) {
    return { ok: false, reason: 'That sprint belongs to another project.' }
  }
  if (sprint && sprint.state === 'completed') {
    return { ok: false, reason: `“${sprint.name}” is completed, so work can’t be added to it.` }
  }
  return { ok: true, item: { ...item, sprintId, updatedAt: now } }
}

export function matchesFilter(item: WorkItem, filter: SprintFilter): boolean {
  if (filter.kind === 'all') return true
  if (filter.kind === 'none') return item.sprintId === null
  return item.sprintId === filter.sprintId
}

/** Reads the `?sprint=` URL value; unknown sprint ids fall back to showing everything. */
export function parseSprintFilter(value: string | null, sprints: Sprint[]): SprintFilter {
  if (value === 'none') return { kind: 'none' }
  if (value && sprints.some((s) => s.id === value)) return { kind: 'sprint', sprintId: value }
  return { kind: 'all' }
}

export function filterToParam(filter: SprintFilter): string {
  if (filter.kind === 'all') return 'all'
  if (filter.kind === 'none') return 'none'
  return filter.sprintId
}

/** Board and list filter: every SprintLab assignee, items with none, or one person. */
export type AssigneeFilter = { kind: 'all' } | { kind: 'none' } | { kind: 'assignee'; assigneeId: string }

export function matchesAssignee(item: WorkItem, filter: AssigneeFilter): boolean {
  if (filter.kind === 'all') return true
  if (filter.kind === 'none') return item.assigneeId == null
  return item.assigneeId === filter.assigneeId
}

const ASSIGNEE_OPTION_PREFIX = 'person:'

/** Select value. A person id never shares the `all` or `none` option values. */
export function assigneeSelectValue(filter: AssigneeFilter): string {
  return filter.kind === 'assignee' ? `${ASSIGNEE_OPTION_PREFIX}${filter.assigneeId}` : filter.kind
}

/** Reads the assignee `<select>`. A `person:` value is that person's id, whatever the id is. */
export function assigneeFilterFromSelect(value: string): AssigneeFilter {
  if (value === 'none') return { kind: 'none' }
  if (value.startsWith(ASSIGNEE_OPTION_PREFIX)) {
    return { kind: 'assignee', assigneeId: value.slice(ASSIGNEE_OPTION_PREFIX.length) }
  }
  return { kind: 'all' }
}

const ASSIGNEE_UNITS_PREFIX = 'units:'

/** UTF-16 code units as hex. Used when `encodeURIComponent` would throw on a lone surrogate. */
function unitsParam(assigneeId: string): string {
  let hex = ''
  for (let index = 0; index < assigneeId.length; index += 1) {
    hex += assigneeId.charCodeAt(index).toString(16).padStart(4, '0')
  }
  return `${ASSIGNEE_UNITS_PREFIX}${hex}`
}

function assigneeIdFromUnits(value: string): string | null {
  const hex = value.slice(ASSIGNEE_UNITS_PREFIX.length)
  if (hex.length === 0 || hex.length % 4 !== 0 || /[^0-9a-f]/.test(hex)) return null
  let assigneeId = ''
  for (let index = 0; index < hex.length; index += 4) {
    assigneeId += String.fromCharCode(Number.parseInt(hex.slice(index, index + 4), 16))
  }
  return assigneeId
}

/** URL value for one person. Encoding keeps `none` and `id:none` distinct, and `none` itself means unassigned. */
export function assigneeParam(assigneeId: string): string {
  try {
    return `id:${encodeURIComponent(assigneeId)}`
  } catch (error) {
    if (!(error instanceof URIError)) throw error
    return unitsParam(assigneeId)
  }
}

/**
 * Reads `?assignee=`. `none` is always items with no SprintLab assignee.
 * `id:` plus an encoded id is that person, and that form never falls through to a raw id.
 * `units:` plus hex code units is a person whose id `encodeURIComponent` cannot write.
 * That form never falls through to a raw id. Any other known id shows that person.
 * Unknown values show everyone.
 */
export function parseAssigneeFilter(value: string | null, assignees: readonly Pick<Assignee, 'id'>[]): AssigneeFilter {
  if (value === 'none') return { kind: 'none' }
  const known = (assigneeId: string) => assignees.some((person) => person.id === assigneeId)
  if (value?.startsWith('id:')) {
    try {
      const decoded = decodeURIComponent(value.slice(3))
      if (known(decoded)) return { kind: 'assignee', assigneeId: decoded }
    } catch {
      // A broken escape is not an id.
    }
    // Do not treat the whole `id:` string as a raw id. Otherwise `id:none` shows the
    // person `id:none` until a person `none` exists, and then silently shows that person.
    return { kind: 'all' }
  }
  if (value?.startsWith(ASSIGNEE_UNITS_PREFIX)) {
    const decoded = assigneeIdFromUnits(value)
    if (decoded != null && known(decoded)) return { kind: 'assignee', assigneeId: decoded }
    return { kind: 'all' }
  }
  if (value && known(value)) return { kind: 'assignee', assigneeId: value }
  return { kind: 'all' }
}
