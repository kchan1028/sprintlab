import type { BuiltInStatus, CustomStatus, Priority, Status, Timestamp, WorkItem, WorkItemType } from './types'

export const WORK_ITEM_TITLE_MAX = 120

export const PRIORITIES: readonly Priority[] = ['low', 'medium', 'high', 'critical']

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
}

export const TYPE_LABELS: Record<WorkItemType, string> = {
  story: 'Story',
  bug: 'Bug',
}

export interface WorkItemInput {
  type: WorkItemType
  assigneeId?: string | null
  title: string
  description: string
  priority: Priority
  acceptanceCriteria: string[]
}

export interface WorkItemErrors {
  title?: string
}

export function emptyWorkItemInput(): WorkItemInput {
  return { type: 'story', title: '', description: '', priority: 'medium', acceptanceCriteria: [''] }
}

export function validateWorkItem(input: WorkItemInput): WorkItemErrors {
  const title = input.title.trim()
  if (title.length === 0) return { title: 'Title is required.' }
  if (title.length > WORK_ITEM_TITLE_MAX) {
    return { title: `Title must be ${WORK_ITEM_TITLE_MAX} characters or fewer.` }
  }
  return {}
}

/** Trims criteria and drops blank ones, so empty rows in the form are not saved. */
export function cleanCriteria(criteria: string[]): string[] {
  return criteria.map((c) => c.trim()).filter((c) => c.length > 0)
}

export function createWorkItem(
  input: WorkItemInput,
  projectId: string,
  id: string,
  now: Timestamp,
): WorkItem {
  return {
    id,
    projectId,
    type: input.type,
    ...(input.assigneeId !== undefined && { assigneeId: input.assigneeId }),
    title: input.title.trim(),
    description: input.description.trim(),
    priority: input.priority,
    acceptanceCriteria: cleanCriteria(input.acceptanceCriteria),
    status: 'backlog',
    sprintId: null,
    createdAt: now,
    updatedAt: now,
  }
}

/** Updates editable fields only; status, sprint and ownership are unchanged. */
export function updateWorkItem(item: WorkItem, input: WorkItemInput, now: Timestamp): WorkItem {
  return {
    ...item,
    type: input.type,
    ...(input.assigneeId !== undefined && { assigneeId: input.assigneeId }),
    title: input.title.trim(),
    description: input.description.trim(),
    priority: input.priority,
    acceptanceCriteria: cleanCriteria(input.acceptanceCriteria),
    updatedAt: now,
  }
}

export function toWorkItemInput(item: WorkItem): WorkItemInput {
  return {
    type: item.type,
    ...(item.assigneeId !== undefined && { assigneeId: item.assigneeId }),
    title: item.title,
    description: item.description,
    priority: item.priority,
    acceptanceCriteria: item.acceptanceCriteria.length > 0 ? [...item.acceptanceCriteria] : [''],
  }
}

/** Board column order. */
export const STATUSES: readonly BuiltInStatus[] = ['backlog', 'ready', 'in_progress', 'review', 'done']

/** Moves an item to another status. Returns the same object when nothing changes, so no save happens. */
export function moveWorkItem(item: WorkItem, status: Status, now: Timestamp): WorkItem {
  if (item.status === status) return item
  return { ...item, status, updatedAt: now }
}

export const STATUS_LABELS: Record<BuiltInStatus, string> = {
  backlog: 'Backlog',
  ready: 'Ready',
  in_progress: 'In Progress',
  review: 'Review',
  done: 'Done',
}

export function projectStatuses(customStatuses: readonly CustomStatus[] = []) {
  return [
    ...STATUSES.map((id) => ({ id, name: STATUS_LABELS[id], category: id })),
    ...customStatuses,
  ]
}

function isCustomStatus(status: Status): status is CustomStatus['id'] {
  return status.startsWith('custom:')
}

export function statusLabel(status: Status, customStatuses: readonly CustomStatus[] = []): string {
  return isCustomStatus(status)
    ? customStatuses.find(({ id }) => id === status)?.name ?? status
    : STATUS_LABELS[status]
}

export function isDone(status: Status, customStatuses: readonly CustomStatus[] = []): boolean {
  return status === 'done' || customStatuses.some(({ id, category }) => id === status && category === 'done')
}
