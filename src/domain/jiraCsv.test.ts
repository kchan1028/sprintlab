import { describe, expect, it } from 'vitest'
import { checkJiraCsv } from './jiraCsv'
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
