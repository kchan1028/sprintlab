import { useEffect, useRef, useState, type ChangeEvent } from 'react'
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
  const [replaceOpen, setReplaceOpen] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const replaceDialog = useRef<HTMLDialogElement>(null)
  const confirmationRef = useRef<HTMLParagraphElement>(null)
  const latestRead = useRef(0)
  const project = data.projects.find((candidate) => candidate.id === projectId)

  const plan = preview && project ? planJiraImport(preview.issues, data.workItems, project.id, data.sprints, project.customStatuses) : null
  const replacePlan = replaceOpen && preview && project
    ? planJiraImport(preview.issues, data.workItems, project.id, data.sprints, project.customStatuses, true)
    : null

  useEffect(() => {
    const dialog = replaceDialog.current
    if (!replaceOpen || !dialog || dialog.open) return
    dialog.showModal()
  }, [replaceOpen])
  // Notices describe what the import will do: an update that keeps its status (completed sprint) isn't listed.
  const keptKeys = new Set(plan?.updated.filter(({ issue, status }) => status !== issue.status).map(({ issue }) => issue.key))
  const moving = preview ? preview.issues.filter((issue) => !keptKeys.has(issue.key)) : []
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

  function confirmImport(replace = false) {
    if (!preview || !project) return
    const activePlan = replace
      ? planJiraImport(preview.issues, data.workItems, project.id, data.sprints, project.customStatuses, true)
      : plan
    if (!activePlan || activePlan.ambiguousKeys.length) return
    const now = currentTimestamp()
    const removed = replace ? data.workItems.filter((item) => item.projectId === project.id).length : 0
    const added = activePlan.added.map((issue) => ({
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
      status: issue.importedStatus,
    }))
    const updated = replace ? [] : activePlan.updated.map(({ issue, item, status }) => ({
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
    dispatch({
      type: 'workItems/imported',
      projectId: project.id,
      newStatuses: activePlan.newStatuses,
      added,
      updated,
      ...(replace && { replace: true }),
    })
    setPreview(null)
    fileInput.current?.focus()
    announce(replace
      ? `Deleted ${removed} work items in ${project.name} and imported ${preview.fileName}. Added ${added.length}.`
      : `Imported ${preview.fileName} into ${project.name}. Added ${added.length} and updated ${updated.length}.`)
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
          {plan && plan.ambiguousKeys.length === 0 && plan.newStatuses.length > 0 && (
            <p className="field-hint">
              This import will add {plan.newStatuses.length === 1 ? 'a status' : 'statuses'} to {project?.name}{' '}
              ({plan.newStatuses.map(({ name }) => name).join(', ')}).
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
            <button type="button" disabled={!plan || plan.ambiguousKeys.length > 0} onClick={() => confirmImport()}>Import Jira issues</button>
            <button type="button" disabled={!project} onClick={() => setReplaceOpen(true)}>Delete all and reimport</button>
            <button type="button" onClick={() => {
              setPreview(null)
              fileInput.current?.focus()
            }}>Cancel Jira import</button>
          </div>
          {project && (
            <p className="field-hint">
              Delete all and reimport removes every work item in {project.name}, then adds the issues in this file. Sprint assignments on those items are not kept.
            </p>
          )}
        </section>
      )}
      {replaceOpen && (
      <dialog
        ref={replaceDialog}
        aria-labelledby="jira-replace-title"
        aria-describedby="jira-replace-detail"
        onClose={(event) => {
          const choice = event.currentTarget.returnValue
          event.currentTarget.returnValue = ''
          setReplaceOpen(false)
          if (choice === 'replace') confirmImport(true)
        }}
      >
        <h1 id="jira-replace-title">Delete all work items in {project?.name ?? 'this project'}?</h1>
        <p id="jira-replace-detail">
          This removes {project ? data.workItems.filter((item) => item.projectId === project.id).length : 0} work items
          in {project?.name ?? 'this project'}, then adds {replacePlan ? issueCount(replacePlan.added.length) : 'the file'}
          {preview ? ` from ${preview.fileName}` : ''}.
          {replacePlan && replacePlan.newStatuses.length > 0 && (
            <> This adds {replacePlan.newStatuses.map(({ name }) => name).join(', ')} to {project?.name}.</>
          )}{' '}
          Sprint assignments and other SprintLab edits on the removed items are lost.
          Sprints and other projects stay. This can’t be undone.
        </p>
        <form method="dialog" className="actions">
          <button value="cancel" autoFocus>Cancel</button>
          <button value="replace" className="danger-button">Delete all work items and import</button>
        </form>
      </dialog>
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

function issueCount(count: number): string {
  return count === 1 ? '1 issue' : `${count} issues`
}
