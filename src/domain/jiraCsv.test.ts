import { describe, expect, it } from 'vitest'
import { checkJiraCsv, jiraImportDescription } from './jiraCsv'
import { WORK_ITEM_TITLE_MAX } from './workItem'

describe('Jira issue exports', () => {
  it('handles BOM, CRLF, reordered columns, multiline fields and repeated unused headers', () => {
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
          input: {
            title: 'Fix "front", brake', description: 'Jira issue BIKE-1\n\nFirst line\r\nSecond line',
            priority: 'critical', type: 'bug',
          },
          status: 'in_progress',
        },
        {
          key: 'BIKE-2',
          input: {
            title: 'Check tires', description: 'Jira issue BIKE-2',
            priority: 'medium', type: 'story',
          },
          status: 'backlog',
        },
      ],
    })
  })

  it('keeps every Jira comment, including bodies that contain semicolons', () => {
    const result = checkJiraCsv(
      'Summary,Issue key,Description,Comment,Comment\n' +
      'Fix brakes,BIKE-1,Pad worn,"04/Sep/24 10:15 AM;Jane Doe;Replace the pads","05/Sep/24 9:00 AM;712020:abc;Second; still one comment"\n' +
      'Check tires,BIKE-2,,,\n' +
      'Note only,BIKE-3,,Just a note,\n',
    )
    expect(result).toMatchObject({
      ok: true,
      issues: [
        {
          key: 'BIKE-1',
          input: {
            description: 'Jira issue BIKE-1\n\nPad worn\n\nJira comments\n\n04/Sep/24 10:15 AM — Jane Doe\nReplace the pads\n\n05/Sep/24 9:00 AM — 712020:abc\nSecond; still one comment',
          },
        },
        { key: 'BIKE-2', input: { description: 'Jira issue BIKE-2' } },
        { key: 'BIKE-3', input: { description: 'Jira issue BIKE-3\n\nJira comments\n\nJust a note' } },
      ],
    })
  })

  it('saves comments when the export has no Description column', () => {
    const entry = '01/Jan/24 9:00 AM\nLooks good'
    const result = checkJiraCsv('Summary,Issue key,Comment\nCheck tires,BIKE-3,01/Jan/24 9:00 AM;;Looks good\n')
    expect(result).toMatchObject({
      ok: true,
      issues: [{ key: 'BIKE-3', comments: [entry], input: { title: 'Check tires' } }],
    })
    if (!result.ok) return
    const [issue] = result.issues
    expect(jiraImportDescription(issue)).toBe(`Jira issue BIKE-3\n\nJira comments\n\n${entry}`)
    expect(jiraImportDescription(issue, 'Keep my notes')).toBe(`Keep my notes\n\nJira comments\n\n${entry}`)
    const existing = [
      'Keep my notes',
      'Jira comments',
      '01/Jan/24 9:00 AM\nOld wording',
      '02/Jan/24 9:00 AM — Sam\nUnchanged',
      'Added after the comments',
    ].join('\n\n')
    expect(jiraImportDescription(issue, existing)).toBe([
      'Keep my notes',
      'Jira comments',
      entry,
      '02/Jan/24 9:00 AM — Sam\nUnchanged',
      'Added after the comments',
    ].join('\n\n'))
    expect(jiraImportDescription(issue, `Talked about Jira comments yesterday\n\n${entry}`)).toBe(
      `Talked about Jira comments yesterday\n\n${entry}`,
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
