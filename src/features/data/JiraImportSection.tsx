import { useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router'
import { STATUS_LABELS, createWorkItem, emptyWorkItemInput, toWorkItemInput, updateWorkItem } from '../../domain/workItem'
import { useAppData } from '../../state/useAppData'
import { MAX_IMPORT_BYTES, MAX_IMPORT_SIZE_LABEL } from './importFile'
import { checkJiraCsv, jiraImportDescription, type JiraIssue } from '../../domain/jiraCsv'
import { mergeJiraFields, planJiraImport } from '../../domain/jiraImportPlan'

type Preview = { fileName: string; issues: JiraIssue[] }

function currentTimestamp(): string {
  return new Date().toISOString()
}

export function JiraImportSection({ announce, confirmation }: {
  announce: (message: string | null) => void
  confirmation: string | null
}) {
  const { data, dispatch } = useAppData()
  const [preview, setPreview] = useState<Preview | null>(null)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const [projectId, setProjectId] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const confirmationRef = useRef<HTMLParagraphElement>(null)
  const latestRead = useRef(0)
  const project = data.projects.find((candidate) => candidate.id === projectId)

  const plan = preview && project ? planJiraImport(preview.issues, data.workItems, project.id, data.sprints) : null
  // Notices describe what the import will do: an update that keeps its status (completed sprint) isn't listed.
  const keptKeys = new Set(plan?.updated.filter(({ issue, status }) => status !== issue.status).map(({ issue }) => issue.key))
  const moving = preview ? preview.issues.filter((issue) => !keptKeys.has(issue.key)) : []
  const unmapped = unmappedStatuses(moving)
  const conflicts = statusConflicts(moving)

  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const read = ++latestRead.current
    const file = event.target.files?.[0]
    event.target.value = ''
    setPreview(null)
    setError('')
    setReading(false)
    if (!file) return
    announce(null)
    if (file.size > MAX_IMPORT_BYTES) {
      setError(`Choose a Jira CSV file no larger than ${MAX_IMPORT_SIZE_LABEL}.`)
      return
    }

    setReading(true)
    try {
      const text = await file.text()
      if (read !== latestRead.current) return
      const result = checkJiraCsv(text)
      if (result.ok) setPreview({ fileName: file.name, issues: result.issues })
      else setError(`${file.name} couldn’t be imported. ${result.message}`)
    } catch {
      if (read === latestRead.current) setError(`${file.name} couldn’t be read.`)
    } finally {
      if (read === latestRead.current) setReading(false)
    }
  }

  function confirmImport() {
    if (!preview || !project || !plan || plan.ambiguousKeys.length) return
    const now = currentTimestamp()
    const added = plan.added.map((issue) => ({
      ...createWorkItem({
        ...emptyWorkItemInput(),
        ...issue.input,
        description: jiraImportDescription(issue),
      }, project.id, crypto.randomUUID(), now),
      jiraIssueKey: issue.key,
      jiraFields: issue.fields,
      ...(issue.assignee !== undefined && { jiraAssignee: issue.assignee }),
      ...(issue.comments !== undefined && { jiraComments: issue.comments }),
      ...(issue.acceptanceCriteria !== undefined && { acceptanceCriteria: issue.acceptanceCriteria }),
      status: issue.status ?? 'backlog',
    }))
    const updated = plan.updated.map(({ issue, item, status }) => ({
      ...updateWorkItem(item, {
        ...toWorkItemInput(item),
        ...issue.input,
        description: jiraImportDescription(issue, item.description),
      }, now),
      acceptanceCriteria: issue.acceptanceCriteria ?? item.acceptanceCriteria,
      jiraIssueKey: issue.key,
      jiraFields: mergeJiraFields(item.jiraFields ?? [], issue.fields),
      ...(issue.assignee !== undefined && { jiraAssignee: issue.assignee }),
      ...(issue.comments !== undefined && { jiraComments: issue.comments }),
      status,
    }))
    dispatch({ type: 'workItems/imported', added, updated })
    setPreview(null)
    fileInput.current?.focus()
    announce(`Imported ${preview.fileName} into ${project.name}. Added ${added.length} and updated ${updated.length}.`)
    requestAnimationFrame(() => confirmationRef.current?.scrollIntoView?.({ block: 'nearest' }))
  }

  return (
    <section className="data-section" aria-labelledby="jira-import-heading">
      <h3 id="jira-import-heading">Import from Jira</h3>
      <p id="jira-import-help">Add or update Jira issues in a SprintLab project. In Jira, export CSV (All fields) using commas. Comments are saved on the work item, separate from its description. An Acceptance Criteria column is saved as the work item's acceptance criteria.</p>
      {data.projects.length === 0 ? (
        <p><Link to="/">Create a project</Link> to import its first issues.</p>
      ) : (
        <div className="field">
          <label htmlFor="jira-file">Jira CSV file (.csv)</label>
          <input
            id="jira-file"
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            aria-describedby={error ? 'jira-import-error' : 'jira-import-help'}
            onChange={readFile}
          />
        </div>
      )}
      <p
        ref={confirmationRef}
        role={confirmation ? 'status' : undefined}
        aria-live="polite"
        aria-atomic="true"
        className={confirmation ? 'announcement' : 'visually-hidden'}
      >
        {confirmation}
      </p>
      {reading && <p aria-live="polite">Reading Jira CSV…</p>}
      {error && <p id="jira-import-error" className="field-error" role="alert">{error}</p>}
      {preview && (
        <section aria-labelledby="jira-preview-heading">
          <h4 id="jira-preview-heading" aria-live="polite">{issueCount(preview.issues.length)} ready to import from {preview.fileName}</h4>
          <div className="field">
            <label htmlFor="jira-project">Destination project</label>
            <select id="jira-project" value={project?.id ?? ''} onChange={(event) => setProjectId(event.target.value)}>
              <option value="">Choose a project</option>
              {data.projects.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </div>
          {unmapped.length > 0 && (
            <p className="field-hint">
              SprintLab doesn’t recognise the Jira {unmapped.length === 1 ? 'status' : 'statuses'}{' '}
              {unmapped.map((name) => `“${name}”`).join(', ')}, so those issues will be imported to Backlog.
              Export with “All fields” so the Status Category column is included and they land in the right column.
            </p>
          )}
          {conflicts.length > 0 && (
            <ul className="field-hint" aria-label="Statuses placed by Jira’s Status Category">
              {conflicts.map(({ name, category, column }) => (
                <li key={`${name}|${category}`}>
                  “{name}” is in Jira’s {category} category, so it will be imported to {column}.
                </li>
              ))}
            </ul>
          )}
          {plan && (
            <div aria-live="polite">
              {plan.ambiguousKeys.length > 0 ? (
                <p className="field-error">
                  This project has multiple work items for {plan.ambiguousKeys.join(', ')}.
                  Keep one work item per Jira key before importing.
                </p>
              ) : (
                <p>{plan.added.length} to add and {plan.updated.length} to update.</p>
              )}
              {plan.updated.length > 0 && (
                <p>Matching issues overwrite the fields included in the CSV. Acceptance criteria are replaced when that column is present, and kept when it is absent. Sprint assignments are kept. Items in completed sprints keep their current status.</p>
              )}
            </div>
          )}
          <div className="actions">
            <button type="button" disabled={!plan || plan.ambiguousKeys.length > 0} onClick={confirmImport}>Import Jira issues</button>
            <button type="button" onClick={() => {
              setPreview(null)
              fileInput.current?.focus()
            }}>Cancel Jira import</button>
          </div>
        </section>
      )}
    </section>
  )
}

/** Distinct name and category pairs where Jira's Status Category overrode the status name. */
function statusConflicts(issues: JiraIssue[]): { name: string; category: string; column: string }[] {
  const seen = new Map<string, { name: string; category: string; column: string }>()
  for (const issue of issues) {
    if (!issue.statusConflict || !issue.status) continue
    const { name, category } = issue.statusConflict
    seen.set(`${name}|${category}`, { name, category, column: STATUS_LABELS[issue.status] })
  }
  return [...seen.values()]
}

/** Distinct Jira statuses that had no SprintLab match, in file order. */
function unmappedStatuses(issues: JiraIssue[]): string[] {
  return [...new Set(issues.flatMap((issue) => (issue.unmappedStatus ? [issue.unmappedStatus] : [])))]
}

function issueCount(count: number): string {
  return count === 1 ? '1 issue' : `${count} issues`
}
