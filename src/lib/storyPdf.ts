import type { StoryDocument } from '../domain/storyExport'
import { PDF_FONT_RANGES } from './pdfFontCoverage'

const INK = '#1f2328'
const MUTED = '#59636e'
const RULE = '#d0d7de'
const LABEL_FILL = '#f3f4f6'

/** A4 is 595.28pt wide; 40pt margins leave this much for content. */
const PAGE_MARGIN = 40
const CONTENT_WIDTH = 595.28 - 2 * PAGE_MARGIN
/** pdfmake adds 4pt padding on each side of every cell and a 1pt rule between and around columns. */
const CELL_CHROME = 2 * 4 + 1
const LABEL_WIDTH = 90
/**
 * Fixed widths, not '*': a '*' column grows to fit its longest word, so a pasted URL could push
 * past the page edge and be clipped. A fixed width makes pdfmake break the word instead.
 */
const DETAIL_VALUE_WIDTH = CONTENT_WIDTH - LABEL_WIDTH - 2 * CELL_CHROME - 1
const COMMENT_WIDTH = CONTENT_WIDTH - CELL_CHROME - 1

/**
 * pdfmake rewrites the definition it is given (list items become layout objects), so every
 * array here is new; passing the story's own arrays would corrupt the app's state.
 *
 * pdfmake's document definition for one story, in the shape of a Jira issue export:
 * a "[KEY] Summary" heading and dates, a two-column details table, then Description,
 * Acceptance criteria and any Jira comments, with page numbers in the footer.
 */
export function storyPdfDefinition(story: StoryDocument) {
  const section = (text: string) => ({ text, style: 'section' })
  return {
    info: { title: story.heading, creator: 'SprintLab' },
    pageSize: 'A4',
    pageMargins: [PAGE_MARGIN, 48, PAGE_MARGIN, 56],
    defaultStyle: { fontSize: 10, color: INK, lineHeight: 1.25 },
    styles: {
      title: { fontSize: 16, bold: true, margin: [0, 0, 0, 4] },
      meta: { fontSize: 9, color: MUTED, margin: [0, 0, 0, 12] },
      section: { fontSize: 12, bold: true, margin: [0, 16, 0, 6] },
      empty: { italics: true, color: MUTED },
    },
    content: [
      { text: story.heading, style: 'title' },
      { text: story.dates, style: 'meta' },
      {
        table: {
          widths: [LABEL_WIDTH, DETAIL_VALUE_WIDTH],
          body: story.details.map(([label, value]) => [{ text: label, bold: true, fillColor: LABEL_FILL }, value]),
        },
        layout: {
          hLineColor: () => RULE,
          vLineColor: () => RULE,
          paddingTop: () => 4,
          paddingBottom: () => 4,
        },
      },
      section('Description'),
      { text: story.description },
      section('Acceptance criteria'),
      story.criteria.length ? { ul: [...story.criteria] } : { text: 'No acceptance criteria yet.', style: 'empty' },
      ...(story.comments.length
        ? [
            section('Comments'),
            ...story.comments.map((comment) => ({
              table: { widths: [COMMENT_WIDTH], body: [[comment]] },
              layout: { hLineColor: () => RULE, vLineColor: () => RULE, paddingTop: () => 6, paddingBottom: () => 6 },
              margin: [0, 0, 0, 6],
            })),
          ]
        : []),
    ],
    footer: (page: number, pages: number) => ({
      columns: [
        { text: 'Exported from SprintLab', color: MUTED, fontSize: 8 },
        { text: `Page ${page} of ${pages}`, alignment: 'right', color: MUTED, fontSize: 8 },
      ],
      margin: [PAGE_MARGIN, 16, PAGE_MARGIN, 0],
    }),
  }
}

function fontCanDraw(codePoint: number): boolean {
  let low = 0
  let high = PDF_FONT_RANGES.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    const [from, to] = PDF_FONT_RANGES[middle]
    if (codePoint < from) high = middle - 1
    else if (codePoint > to) low = middle + 1
    else return true
  }
  return false
}

/**
 * Characters in the story that the PDF's bundled font can't draw (CJK, emoji, flags, ✓ …),
 * each listed once as the reader sees it. They would print as blanks, so the export warns.
 */
export function unprintableCharacters(story: StoryDocument): string[] {
  const text = [story.heading, ...story.details.flat(), story.description, ...story.criteria, ...story.comments].join('\n')
  const missing = new Set<string>()
  // Whole characters as the reader sees them (a flag is one); code points where Segmenter is missing.
  const segments =
    typeof Intl.Segmenter === 'function'
      ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), ({ segment }) => segment)
      : Array.from(text)
  for (const segment of segments) {
    if (/^\s+$/u.test(segment)) continue
    if ([...segment].some((char) => !fontCanDraw(char.codePointAt(0)!))) missing.add(segment)
  }
  return [...missing]
}

/** Builds the PDF. pdfmake and its fonts (about 1.6 MB) load only when someone exports. */
export async function storyPdfBlob(story: StoryDocument): Promise<Blob> {
  const [{ default: pdfMake }, { default: fonts }] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ])
  pdfMake.addVirtualFileSystem(fonts)
  return pdfMake.createPdf(storyPdfDefinition(story)).getBlob()
}
