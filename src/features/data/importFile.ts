import type { AppData } from '../../domain/types'
import { parseAppData } from '../../repository/storage'
import { integrityProblem } from '../../repository/validate'

const BYTES_PER_MEBIBYTE = 1024 * 1024

/** Larger than any realistic SprintLab backup, and near browser storage limits. */
export const MAX_IMPORT_BYTES = 5 * BYTES_PER_MEBIBYTE
export const MAX_IMPORT_SIZE_LABEL = `${MAX_IMPORT_BYTES / BYTES_PER_MEBIBYTE} MB`
export const TOO_LARGE_MESSAGE = `This file is larger than ${MAX_IMPORT_SIZE_LABEL}, which is too large for a SprintLab backup.`

export type ImportCheck = { ok: true; data: AppData } | { ok: false; message: string }

/** Validates a backup file's text with the same rules as loading, plus cross-record checks. */
export function checkImport(text: string, sizeBytes: number): ImportCheck {
  if (sizeBytes > MAX_IMPORT_BYTES) {
    return { ok: false, message: TOO_LARGE_MESSAGE }
  }
  const parsed = parseAppData(text)
  if (!parsed.ok) {
    return {
      ok: false,
      message:
        parsed.error === 'unsupported_version'
          ? 'This backup is from a newer version of SprintLab and can’t be opened by this version.'
          : 'This file isn’t a valid SprintLab backup. It may be damaged, edited, or a different kind of file.',
    }
  }
  const problem = integrityProblem(parsed.data)
  if (problem) return { ok: false, message: `This backup is inconsistent: ${problem}` }
  return { ok: true, data: parsed.data }
}

export function summarize(data: AppData): string {
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`
  const projectsAndItems = `${n(data.projects.length, 'project', 'projects')}, ${n(data.workItems.length, 'work item', 'work items')}`
  const sprints = n(data.sprints.length, 'sprint', 'sprints')
  if (!data.assignees?.length) return `${projectsAndItems} and ${sprints}`
  return `${projectsAndItems}, ${sprints} and ${n(data.assignees.length, 'assignee', 'assignees')}`
}
