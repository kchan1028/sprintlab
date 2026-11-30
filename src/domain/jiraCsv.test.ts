import { describe, expect, it } from 'vitest'
import { checkJiraCsv, jiraImportDescription, jiraStatus } from './jiraCsv'
import { WORK_ITEM_TITLE_MAX } from './workItem'

describe('Jira issue exports', () => {
  it('handles BOM, CRLF, reordered columns, multiline fields and repeated headers', () => {
    const result = checkJiraCsv(
      '\uFEFFIssue key,Summary,Issue Type,Priority,Status,Description,Comment,Comment\r\n' +
      'BIKE-1,"Fix ""front"", brake",Bug,Highest,In Progress,"First line\r\nSecond line",,\r\n' +
      'BIKE-2,Check tires,Task,Unknown,Custom,,,',
    )
    expect(result).toEqual({
      ok: true,
      issues: [
        {
          key: 'BIKE-1',
          fields: [
            { name: 'Issue key', value: 'BIKE-1' }, { name: 'Summary', value: 'Fix "front", brake' },
            { name: 'Issue Type', value: 'Bug' }, { name: 'Priority', value: 'Highest' },
            { name: 'Status', value: 'In Progress' }, { name: 'Description', value: 'First line\r\nSecond line' },
            { name: 'Comment', value: '' }, { name: 'Comment', value: '' },
          ],
          comments: [],
          input: {
            title: 'Fix "front", brake', description: 'Jira issue BIKE-1\n\nFirst line\r\nSecond line',
            priority: 'critical', type: 'bug',
          },
          status: 'in_progress',
        },
        {
          key: 'BIKE-2',
          fields: [
            { name: 'Issue key', value: 'BIKE-2' }, { name: 'Summary', value: 'Check tires' },
            { name: 'Issue Type', value: 'Task' }, { name: 'Priority', value: 'Unknown' },
            { name: 'Status', value: 'Custom' }, { name: 'Description', value: '' },
            { name: 'Comment', value: '' }, { name: 'Comment', value: '' },
          ],
          comments: [],
          input: {
            title: 'Check tires', description: 'Jira issue BIKE-2',
            priority: 'medium', type: 'story',
          },
          status: 'backlog',
          customStatusName: 'Custom',
        },
      ],
    })
  })

  it.each([
    ['To Do', 'backlog'], ['Reopened', 'backlog'],
    ['Selected for Development', 'ready'],
    ['In Progress', 'in_progress'], ['Blocked', 'in_progress'],
    ['Code Review', 'review'], ['QA', 'review'], ['In Testing', 'review'],
    ['Done', 'done'], ['Closed', 'done'], ["Won't Do", 'done'],
  ] as const)('maps the Jira status %j to %s', (name, status) => {
    expect(jiraStatus(name)).toEqual({ status, known: true, conflict: false })
  })

  it('lets the Status Category win when a known name disagrees with it, and refine it when they agree', () => {
    expect(jiraStatus('Approved', 'Done')).toEqual({ status: 'done', known: true, conflict: true })
    expect(jiraStatus('On Hold', 'In Progress')).toEqual({ status: 'in_progress', known: true, conflict: true })
    expect(jiraStatus('In Review', 'To Do')).toEqual({ status: 'backlog', known: true, conflict: true })
    expect(jiraStatus('Code Review', 'In Progress')).toEqual({ status: 'review', known: true, conflict: false })
    expect(jiraStatus('Selected for Development', 'To Do')).toEqual({ status: 'ready', known: true, conflict: false })
    expect(jiraStatus('Done', 'Done')).toEqual({ status: 'done', known: true, conflict: false })
  })

  it('falls back to the Status Category for custom statuses, then to Backlog', () => {
    expect(jiraStatus('Waiting on vendor', 'In Progress')).toEqual({ status: 'in_progress', known: true, conflict: false })
    expect(jiraStatus('Shipped to prod', 'Done')).toEqual({ status: 'done', known: true, conflict: false })
    expect(jiraStatus('Triage', 'To Do')).toEqual({ status: 'backlog', known: true, conflict: false })
    expect(jiraStatus('Triage')).toEqual({ status: 'backlog', known: false, conflict: false })
    expect(jiraStatus('  ')).toEqual({ status: 'backlog', known: true, conflict: false })
  })

  it('uses the Status Category when the export has no Status column', () => {
    const result = checkJiraCsv('Summary,Issue key,Status Category\nA,BIKE-1,Done\nB,BIKE-2,In Progress\n')
    if (!result.ok) throw new Error(result.message)
    expect(result.issues.map(({ status, customStatusName }) => ({ status, customStatusName }))).toEqual([
      { status: 'done', customStatusName: undefined },
      { status: 'in_progress', customStatusName: undefined },
    ])
  })

  it('reads the Status Category column and keeps names that need their own column', () => {
    const result = checkJiraCsv(
      'Summary,Issue key,Status,Status Category\n' +
      'A,BIKE-1,Waiting on vendor,In Progress\n' +
      'B,BIKE-2,Code Review,In Progress\n' +
      'C,BIKE-3,Mystery,\n' +
      'D,BIKE-4,In Review,To Do\n',
    )
    if (!result.ok) throw new Error(result.message)
    expect(result.issues.map(({ key, status, customStatusName, statusConflict }) => ({ key, status, customStatusName, statusConflict }))).toEqual([
      { key: 'BIKE-1', status: 'in_progress', customStatusName: 'Waiting on vendor', statusConflict: undefined },
      { key: 'BIKE-2', status: 'review', customStatusName: 'Code Review', statusConflict: undefined },
      { key: 'BIKE-3', status: 'backlog', customStatusName: 'Mystery', statusConflict: undefined },
      { key: 'BIKE-4', status: 'backlog', customStatusName: 'In Review', statusConflict: undefined },
    ])
  })

  it('keeps every Jira comment, including bodies that contain semicolons', () => {
    const result = checkJiraCsv(
      'Summary,Issue key,Description,Comment,Comment\n' +
      'Fix brakes,BIKE-1,Pad worn,"04/Sep/24 10:15 AM;Jane Doe;Replace the pads","05/Sep/24 9:00 AM;712020:abc;Second; still one comment"\n' +
      'Check tires,BIKE-2,,,\n' +
      'Note only,BIKE-3,,Just a note,\n' +
      'Plain text,BIKE-4,,Check brakes; inspect pads; replace cable,\n' +
      'Numeric date,BIKE-5,,"29/10/22 21:40 PM;admin;Import comment",\n',
    )
    expect(result).toMatchObject({
      ok: true,
      issues: [
        {
          key: 'BIKE-1',
          comments: [
            '04/Sep/24 10:15 AM — Jane Doe\nReplace the pads',
            '05/Sep/24 9:00 AM — 712020:abc\nSecond; still one comment',
          ],
          input: { description: 'Jira issue BIKE-1\n\nPad worn' },
        },
        { key: 'BIKE-2', comments: [], input: { description: 'Jira issue BIKE-2' } },
        { key: 'BIKE-3', comments: ['Just a note'], input: { description: 'Jira issue BIKE-3' } },
        {
          key: 'BIKE-4',
          comments: ['Check brakes; inspect pads; replace cable'],
          input: { description: 'Jira issue BIKE-4' },
        },
        {
          key: 'BIKE-5',
          comments: ['29/10/22 21:40 PM — admin\nImport comment'],
          input: { description: 'Jira issue BIKE-5' },
        },
      ],
    })
  })

  it('reads acceptance criteria without putting them in the description', () => {
    const result = checkJiraCsv(
      'Summary,Issue key,Description,Custom field (Acceptance Criteria),Custom field (Acceptance Criteria)\n' +
      'Fix brakes,BIKE-1,Pad worn,,"* Stops safely\n  in traffic\n- [x] Keeps the notes"\n' +
      'Check tires,BIKE-2,Notes,,\n' +
      'Plain,BIKE-3,,"Given a rider, they can save",\n' +
      'Lines,BIKE-4,,"First line\nSecond line",\n' +
      'Numbered,BIKE-5,,"# Stops in the wet\n## On both wheels\n* Pads replaced",\n',
    )
    expect(result).toMatchObject({
      ok: true,
      issues: [
        {
          key: 'BIKE-1',
          acceptanceCriteria: ['Stops safely in traffic', 'Keeps the notes'],
          input: { description: 'Jira issue BIKE-1\n\nPad worn' },
        },
        { key: 'BIKE-2', acceptanceCriteria: [], input: { description: 'Jira issue BIKE-2\n\nNotes' } },
        { key: 'BIKE-3', acceptanceCriteria: ['Given a rider, they can save'] },
        { key: 'BIKE-4', acceptanceCriteria: ['First line', 'Second line'] },
        { key: 'BIKE-5', acceptanceCriteria: ['Stops in the wet', 'On both wheels', 'Pads replaced'] },
      ],
    })
    if (!result.ok) return
    expect(result.issues[0].input.description).not.toContain('Stops safely')
    const withId = checkJiraCsv('Summary,Issue key,Custom field (Acceptance Criteria) [customfield_10034]\nFix brakes,BIKE-1,Stops safely\n')
    expect(withId).toMatchObject({ ok: true, issues: [{ acceptanceCriteria: ['Stops safely'] }] })
    const absent = checkJiraCsv('Summary,Issue key\nFix brakes,BIKE-1\n')
    expect(absent.ok).toBe(true)
    if (!absent.ok) return
    expect(absent.issues[0].acceptanceCriteria).toBeUndefined()
    const boxes = checkJiraCsv(
      'Summary,Issue key,Acceptance Criteria\n' +
      'Fix brakes,BIKE-1,"- [ ]\n- [x]\n* Real criterion"\n',
    )
    expect(boxes).toMatchObject({ ok: true, issues: [{ acceptanceCriteria: ['Real criterion'] }] })
    const separate = checkJiraCsv(
      'Summary,Issue key,Custom field (Acceptance Criteria),Custom field (Acceptance Criteria)\n' +
      'Fix brakes,BIKE-1,* Stops safely,Keeps the notes\n',
    )
    expect(separate).toMatchObject({ ok: true, issues: [{ acceptanceCriteria: ['Stops safely', 'Keeps the notes'] }] })
    const plain = checkJiraCsv(
      'Summary,Issue key,Acceptance Criteria\n' +
      'Fix brakes,BIKE-1,"* Stops safely\nKeeps the notes\n\n  Still separate"\n',
    )
    expect(plain).toMatchObject({ ok: true, issues: [{ acceptanceCriteria: ['Stops safely', 'Keeps the notes', 'Still separate'] }] })
    const beforeMarker = checkJiraCsv(
      'Summary,Issue key,Acceptance Criteria\n' +
      'Fix brakes,BIKE-1,"First criterion\n  Second criterion\n* Third criterion"\n',
    )
    expect(beforeMarker).toMatchObject({
      ok: true,
      issues: [{ acceptanceCriteria: ['First criterion', 'Second criterion', 'Third criterion'] }],
    })
    const emptyMarkers = checkJiraCsv(
      'Summary,Issue key,Acceptance Criteria\n' +
      'Fix brakes,BIKE-1,"* \n# \n* Real"\n',
    )
    expect(emptyMarkers).toMatchObject({ ok: true, issues: [{ acceptanceCriteria: ['Real'] }] })
    const onlyMarker = checkJiraCsv(
      'Summary,Issue key,Acceptance Criteria\n' +
      'Fix brakes,BIKE-1,"* "\n',
    )
    expect(onlyMarker).toMatchObject({ ok: true, issues: [{ acceptanceCriteria: [] }] })
    const bareMarker = checkJiraCsv(
      'Summary,Issue key,Acceptance Criteria\n' +
      'Fix brakes,BIKE-1,"*\n#"\n',
    )
    expect(bareMarker).toMatchObject({ ok: true, issues: [{ acceptanceCriteria: [] }] })
    const checkboxText = checkJiraCsv(
      'Summary,Issue key,Acceptance Criteria\n' +
      'Fix brakes,BIKE-1,* [x]=0 is accepted\n',
    )
    expect(checkboxText).toMatchObject({ ok: true, issues: [{ acceptanceCriteria: ['[x]=0 is accepted'] }] })
  })

  it('keeps comments off the description when the export has no Description column', () => {
    const entry = '01/Jan/24 9:00 AM\nLooks good'
    const sameTime = '01/Jan/24 9:00 AM — Sam\nSecond comment'
    const result = checkJiraCsv(
      'Summary,Issue key,Comment,Comment\n' +
      `Check tires,BIKE-3,01/Jan/24 9:00 AM;;${entry.split('\n')[1]},"01/Jan/24 9:00 AM;Sam;Second comment"\n`,
    )
    expect(result).toMatchObject({
      ok: true,
      issues: [{ key: 'BIKE-3', comments: [entry, sameTime], input: { title: 'Check tires' } }],
    })
    if (!result.ok) return
    expect(jiraImportDescription(result.issues[0], 'Keep my notes\n\nJira comments\n\nOld text')).toBe(
      'Keep my notes\n\nJira comments\n\nOld text',
    )
  })

  it.each([true, false])('preserves long summaries when the Description column is present: %s', (withDescription) => {
    const prefix = 'x'.repeat(WORK_ITEM_TITLE_MAX - 2)
    const fullSummary = prefix + '🚲 details'
    const otherTitle = 'y'.repeat(WORK_ITEM_TITLE_MAX)
    const result = checkJiraCsv(withDescription
      ? `Summary,Issue key,Description\n${fullSummary},ABC-1,Original description\n${otherTitle},ABC-2,`
      : `Summary,Issue key\n${fullSummary},ABC-1\n${otherTitle},ABC-2`)

    expect(result).toMatchObject({
      ok: true,
      issues: [
        {
          key: 'ABC-1',
          ...(!withDescription && { fullSummary }),
          input: {
            title: prefix + '…',
            ...(withDescription && { description: `Jira issue ABC-1\n\n${fullSummary}\n\nOriginal description` }),
          },
        },
        { key: 'ABC-2', input: { title: otherTitle } },
      ],
    })
  })

  it.each([
    ['', /no issues/],
    [' \r\n', /no issues/],
    ['Title,Key\nHello,ABC-1', /Summary and Issue key/],
    ['Summary,Issue key', /no issues/],
    ['Summary,Issue key\n"Unclosed,ABC-1', /quotes/],
    ['Summary,Issue key\n"Closed"extra,ABC-1', /quotes/],
    ['Summary,Issue key\nMissing key,', /empty issue key/],
    ['Summary,Issue key\nFirst,ABC-1\nSecond,abc-1', /more than once/],
    ['Summary,Issue key\n,ABC-1', /Title is required/],
  ])('rejects invalid CSV without returning work items', (csv, message) => {
    expect(checkJiraCsv(csv)).toEqual({ ok: false, message: expect.stringMatching(message) })
  })
})
