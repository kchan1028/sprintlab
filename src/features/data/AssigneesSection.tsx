import { useState, type FormEvent } from 'react'
import { useAppData } from '../../state/useAppData'

export function AssigneesSection({ announce }: { announce: (message: string) => void }) {
  const { data, dispatch } = useAppData()
  const assignees = data.assignees ?? []
  const [name, setName] = useState('')

  function addAssignee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) return
    dispatch({ type: 'assignee/created', assignee: { id: crypto.randomUUID(), name: trimmedName } })
    setName('')
    announce(`Added ${trimmedName} to SprintLab assignees.`)
  }

  return (
    <section aria-labelledby="assignees-heading" className="data-section">
      <h3 id="assignees-heading">SprintLab assignees</h3>
      <p>Add people you can assign to work items. Their names are saved in this browser, and they need no account.</p>
      <form onSubmit={addAssignee}>
        <div className="field">
          <label htmlFor="assignee-name">Assignee name</label>
          <input id="assignee-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required />
        </div>
        <button type="submit" disabled={!name.trim()}>Add assignee</button>
      </form>
      {assignees.length > 0 && <ul>{assignees.map((person) => <li key={person.id}>{person.name}</li>)}</ul>}
    </section>
  )
}
