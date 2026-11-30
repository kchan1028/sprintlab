import type { AppData, CustomStatusId, Project, Sprint, WorkItem } from '../domain/types'
import { STATUSES, STATUS_LABELS } from '../domain/workItem'

/**
 * Structural checks for stored records. They catch hand-edited or damaged data
 * before it reaches components that assume the right types. Reused by import (#15).
 */

type Obj = Record<string, unknown>

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const oneOf = <T extends string>(v: unknown, options: readonly T[]): v is T =>
  isStr(v) && (options as readonly string[]).includes(v)

const isCustomStatusId = (v: unknown): v is CustomStatusId => isStr(v) && /^custom:[1-9]\d*$/.test(v)

function validCustomStatuses(value: unknown): boolean {
  if (!Array.isArray(value)) return false
  const ids = new Set<string>()
  const names = new Set(Object.values(STATUS_LABELS).map((name) => name.toLowerCase()))
  return value.every((entry: unknown) => {
    if (!isObj(entry) || !isCustomStatusId(entry.id) ||
        !isStr(entry.name) || !entry.name.trim() || entry.name !== entry.name.trim() ||
        !oneOf(entry.category, STATUSES)) return false
    const name = entry.name.toLowerCase()
    if (ids.has(entry.id) || names.has(name)) return false
    ids.add(entry.id)
    names.add(name)
    return true
  })
}

export function isProject(v: unknown): v is Project {
  return isObj(v) && isStr(v.id) && isStr(v.name) && isStr(v.description) && isStr(v.createdAt) && isStr(v.updatedAt) &&
    (v.customStatuses === undefined || validCustomStatuses(v.customStatuses)) &&
    (v.boardStatusOrder === undefined || (
      Array.isArray(v.boardStatusOrder) &&
      v.boardStatusOrder.every((id: unknown) => oneOf(id, STATUSES) || isCustomStatusId(id))
    ))
}

export function isWorkItem(v: unknown): v is WorkItem {
  return (
    isObj(v) &&
    isStr(v.id) &&
    isStr(v.projectId) &&
    oneOf(v.type, ['story', 'bug']) &&
    isStr(v.title) &&
    (v.jiraIssueKey === undefined || (isStr(v.jiraIssueKey) && v.jiraIssueKey.trim().length > 0)) &&
    (v.jiraFields === undefined || (
      Array.isArray(v.jiraFields) && v.jiraFields.every((field) => isObj(field) && isStr(field.name) && isStr(field.value))
    )) &&
    (v.jiraAssignee == null || isStr(v.jiraAssignee)) &&
    (v.jiraComments === undefined || (Array.isArray(v.jiraComments) && v.jiraComments.every((entry) => isStr(entry) && entry.trim().length > 0))) &&
    (v.assigneeId == null || isStr(v.assigneeId)) &&
    isStr(v.description) &&
    oneOf(v.priority, ['low', 'medium', 'high', 'critical']) &&
    Array.isArray(v.acceptanceCriteria) &&
    v.acceptanceCriteria.every(isStr) &&
    (oneOf(v.status, STATUSES) || isCustomStatusId(v.status)) &&
    (v.sprintId === null || isStr(v.sprintId)) &&
    isStr(v.createdAt) &&
    isStr(v.updatedAt)
  )
}

export function isSprint(v: unknown): v is Sprint {
  return (
    isObj(v) &&
    isStr(v.id) &&
    isStr(v.projectId) &&
    isStr(v.name) &&
    isStr(v.goal) &&
    isStr(v.startDate) &&
    isStr(v.endDate) &&
    oneOf(v.state, ['planned', 'active', 'completed']) &&
    isStr(v.review) &&
    isObj(v.retro) &&
    isStr(v.retro.wentWell) &&
    isStr(v.retro.toImprove) &&
    isStr(v.retro.actions)
  )
}

/** True when every record has the expected fields and types. */
export function hasValidRecords(data: AppData): boolean {
  const validAssignees = data.assignees === undefined || (
    Array.isArray(data.assignees) && data.assignees.every((entry: unknown) =>
      isObj(entry) && isStr(entry.id) && entry.id.trim() && isStr(entry.name) && entry.name.trim(),
    )
  )
  if (!validAssignees || !data.projects.every(isProject) || !data.workItems.every(isWorkItem) || !data.sprints.every(isSprint)) return false
  const allowed = new Map(data.projects.map((project) => [project.id, new Set(project.customStatuses?.map(({ id }) => id))]))
  return data.workItems.every((item) => !isCustomStatusId(item.status) || allowed.get(item.projectId)?.has(item.status) === true)
}

/**
 * Cross-record checks for imported files: unique ids, and every reference
 * points at something that exists in the same project. Returns a reason, or null.
 * Not applied on load, so one dangling reference can't lock someone out of their data.
 */
export function integrityProblem(data: AppData): string | null {
  for (const [label, list] of [
    ['project', data.projects],
    ['assignee', data.assignees ?? []],
    ['work item', data.workItems],
    ['sprint', data.sprints],
  ] as const) {
    const ids = new Set<string>()
    for (const record of list) {
      if (ids.has(record.id)) return `Two ${label}s share the id “${record.id}”.`
      ids.add(record.id)
    }
  }

  const assigneeIds = new Set(data.assignees?.map((person) => person.id))
  const projectIds = new Set(data.projects.map((p) => p.id))
  const sprintProject = new Map(data.sprints.map((s) => [s.id, s.projectId]))

  for (const s of data.sprints) {
    if (!projectIds.has(s.projectId)) return `Sprint “${s.name}” belongs to a project that isn't in the file.`
  }
  for (const w of data.workItems) {
    if (w.assigneeId != null && !assigneeIds.has(w.assigneeId)) {
      return `Work item “${w.title}” points to an assignee that isn’t in the file.`
    }
    if (!projectIds.has(w.projectId)) return `Work item “${w.title}” belongs to a project that isn't in the file.`
    if (w.sprintId !== null && sprintProject.get(w.sprintId) !== w.projectId) {
      return `Work item “${w.title}” points to a sprint that isn't in its project.`
    }
  }
  for (const projectId of projectIds) {
    const active = data.sprints.filter((s) => s.projectId === projectId && s.state === 'active')
    if (active.length > 1) return 'A project has more than one active sprint.'
  }
  return null
}
