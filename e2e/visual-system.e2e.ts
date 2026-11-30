// Source areas this spec covers, read by the agent-pipeline test map:
// @covers src/index.css
import { inflateSync } from 'node:zlib'
import { devices, expect, test, type Locator, type Page } from '@playwright/test'

const WHITE = 'rgb(255, 255, 255)'
const LIGHT_TEXT = 'rgb(28, 25, 21)'
const DARK_TEXT = 'rgb(233, 237, 244)'
const LIGHT_PRIMARY_TEXT = 'rgb(255, 253, 248)'
const DARK_PRIMARY_TEXT = 'rgb(17, 19, 24)'
const LIGHT_PRIMARY = 'rgb(14, 79, 66)'
const LIGHT_PRIMARY_HOVER = 'rgb(10, 60, 50)'
const DARK_PRIMARY = 'rgb(158, 224, 210)'
const DARK_PRIMARY_HOVER = 'rgb(201, 243, 234)'
const LIGHT_DANGER = 'rgb(159, 29, 29)'
const LIGHT_DANGER_HOVER = 'rgb(122, 21, 21)'
const DARK_DANGER = 'rgb(255, 180, 169)'
const DARK_DANGER_TEXT = 'rgb(53, 20, 17)'
const DARK_DANGER_HOVER = 'rgb(255, 208, 200)'
const LIGHT_SUBTLE = 'rgb(239, 232, 219)'
const DARK_SUBTLE = 'rgb(23, 27, 34)'
const LIGHT_SURFACE = 'rgb(255, 253, 248)'
const DARK_SURFACE = 'rgb(30, 35, 44)'
const LIGHT_CANVAS = 'rgb(243, 239, 230)'
const DARK_CANVAS = 'rgb(17, 19, 24)'
const LIGHT_MUTED = 'rgb(63, 56, 50)'
const DARK_MUTED = 'rgb(174, 185, 200)'
const LIGHT_BORDER = 'rgb(221, 212, 196)'
const DARK_BORDER = 'rgb(52, 61, 74)'
const LIGHT_CONTROL_BORDER = 'rgb(141, 130, 114)'
const DARK_CONTROL_BORDER = 'rgb(120, 135, 153)'
const DARK_PROGRESS_TRACK = 'rgb(105, 119, 137)'
const DARK_CONTROL_HOVER = 'rgb(41, 47, 58)'

function channel(value: number) {
  const unit = value / 255
  return unit <= 0.03928 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4
}

function contrast(foreground: string, background: string) {
  const luminance = (color: string) => {
    const [red, green, blue] = color.match(/\d+/g)!.map(Number)
    return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue)
  }
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (lighter + 0.05) / (darker + 0.05)
}

async function expectReadable(control: Locator, foreground: string, background: string) {
  await expect(control).toHaveCSS('color', foreground)
  await expect(control).toHaveCSS('background-color', background)
  await expect(control).toHaveCSS('border-top-color', background)
  await expect(control).toHaveCSS('filter', 'none')
  expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5)
}

async function openDemo(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'add a demo project' }).click()
  await page.getByRole('link', { name: 'SprintLab (demo)' }).click()
}

async function selectedLabelFits(select: Locator) {
  const room: { label: string; spare: number } = await select.evaluate((element) => {
    const selected = element.querySelector('option:checked')
    const label = selected?.textContent ?? ''
    const view = element.ownerDocument.defaultView
    if (!view) return { label, spare: 0 }
    const computed = view.getComputedStyle(element)
    const probe = element.ownerDocument.createElement('span')
    probe.textContent = label
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font:' + computed.font
    element.ownerDocument.body.append(probe)
    const textWidth = probe.getBoundingClientRect().width
    probe.remove()
    const padding = Number.parseFloat(computed.paddingLeft) + Number.parseFloat(computed.paddingRight)
    return { label, spare: element.clientWidth - padding - textWidth }
  })
  expect(room.label).toBe('In Progress')
  // The native menu arrow sits inside the control, past the text and padding.
  expect(room.spare).toBeGreaterThanOrEqual(16)
}

// Chromium paints the bar on ::-webkit-progress-* and leaves those pseudos' computed styles empty.
function progressColor(png: Buffer, fractionX: number) {
  let offset = 8
  let width = 0
  let height = 0
  let channels = 0
  const chunks: Buffer[] = []
  while (offset < png.length) {
    const length = png.readUInt32BE(offset)
    const type = png.subarray(offset + 4, offset + 8).toString('ascii')
    const data = png.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      channels = data[9] === 6 ? 4 : 3
    } else if (type === 'IDAT') chunks.push(data)
    else if (type === 'IEND') break
    offset += 12 + length
  }
  const raw = inflateSync(Buffer.concat(chunks))
  const stride = width * channels
  let previous = Buffer.alloc(stride)
  const y = Math.floor(height / 2)
  let row = previous
  for (let line = 0; line <= y; line++) {
    const start = line * (stride + 1)
    const filter = raw[start]
    const scan = raw.subarray(start + 1, start + 1 + stride)
    row = Buffer.alloc(stride)
    for (let index = 0; index < stride; index++) {
      const left = index >= channels ? row[index - channels] : 0
      const up = previous[index]
      const upLeft = index >= channels ? previous[index - channels] : 0
      const sample = scan[index]
      if (filter === 0) row[index] = sample
      else if (filter === 1) row[index] = (sample + left) & 255
      else if (filter === 2) row[index] = (sample + up) & 255
      else if (filter === 3) row[index] = (sample + Math.floor((left + up) / 2)) & 255
      else if (filter === 4) {
        const paeth = left + up - upLeft
        let predictor = left
        if (Math.abs(paeth - up) < Math.abs(paeth - predictor)) predictor = up
        if (Math.abs(paeth - upLeft) < Math.abs(paeth - predictor)) predictor = upLeft
        row[index] = (sample + predictor) & 255
      } else throw new Error(`png filter ${filter}`)
    }
    previous = row
  }
  const x = Math.min(width - 1, Math.max(0, Math.round((width - 1) * fractionX)))
  const index = x * channels
  return `rgb(${row[index]}, ${row[index + 1]}, ${row[index + 2]})`
}

test('primary and danger labels stay readable on hover @smoke', async ({ page }) => {
  await page.goto('/')
  const primary = page.getByRole('button', { name: 'New project' })
  await page.getByLabel('Appearance').selectOption('light')
  await primary.hover()
  await expectReadable(primary, LIGHT_PRIMARY_TEXT, LIGHT_PRIMARY_HOVER)
  await page.getByLabel('Appearance').selectOption('dark')
  await primary.hover()
  await expectReadable(primary, DARK_PRIMARY_TEXT, DARK_PRIMARY_HOVER)

  await page.getByRole('button', { name: 'add a demo project' }).click()
  await page.getByRole('link', { name: 'SprintLab (demo)' }).click()
  await page.getByRole('button', { name: 'Delete project', exact: true }).click()
  const danger = page.getByRole('button', { name: 'Delete project', exact: true })
  await page.getByLabel('Appearance').selectOption('light')
  await danger.hover()
  await expectReadable(danger, WHITE, LIGHT_DANGER_HOVER)
  await page.getByLabel('Appearance').selectOption('dark')
  await danger.hover()
  await expectReadable(danger, DARK_DANGER_TEXT, DARK_DANGER_HOVER)
})

test('hover colors stay off when the pointer cannot hover', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ ...devices['Pixel 5'], baseURL })
  const page = await context.newPage()
  try {
    await page.goto('/')
    expect(await page.evaluate("matchMedia('(hover: hover) and (pointer: fine)').matches")).toBe(false)
    const primary = page.getByRole('button', { name: 'New project' })
    await page.getByLabel('Appearance').selectOption('light')
    await primary.hover()
    expect(await primary.evaluate((element) => element.matches(':hover'))).toBe(true)
    await expect(primary).toHaveCSS('background-color', LIGHT_PRIMARY)
    await expect(primary).toHaveCSS('color', LIGHT_PRIMARY_TEXT)
    await page.getByLabel('Appearance').selectOption('dark')
    await primary.hover()
    expect(await primary.evaluate((element) => element.matches(':hover'))).toBe(true)
    await expect(primary).toHaveCSS('background-color', DARK_PRIMARY)
    await expect(primary).toHaveCSS('color', DARK_PRIMARY_TEXT)
  } finally {
    await context.close()
  }
})

test('a press keeps the button at full size', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const primary = page.getByRole('button', { name: 'New project' })
  await primary.hover()
  await page.mouse.down()
  await expect(primary).toHaveCSS('scale', 'none')
  await page.mouse.up()
})

test('a narrow board column keeps the full status label and wraps beside Edit @smoke', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await openDemo(page)
  const select = page.getByLabel('Status of Data safety: delete, export and import')
  const edit = page.getByRole('button', { name: 'Edit Data safety: delete, export and import' })
  await expect(select).toHaveValue('in_progress')
  const narrowSelect = await select.boundingBox()
  const narrowEdit = await edit.boundingBox()
  expect(narrowSelect && narrowEdit).toBeTruthy()
  expect(narrowEdit!.y).toBeGreaterThanOrEqual(narrowSelect!.y + narrowSelect!.height - 1)
  await selectedLabelFits(select)

  await page.setViewportSize({ width: 960, height: 900 })
  const wideSelect = await select.boundingBox()
  const wideEdit = await edit.boundingBox()
  expect(wideSelect && wideEdit).toBeTruthy()
  expect(Math.abs(wideEdit!.y - wideSelect!.y)).toBeLessThan(8)
  expect(wideEdit!.x).toBeGreaterThanOrEqual(wideSelect!.x + wideSelect!.width - 1)
  const floor = Number(await page.evaluate('parseFloat(getComputedStyle(document.documentElement).fontSize) * 10.5'))
  expect(wideSelect!.width).toBeGreaterThanOrEqual(floor - 1)
  await selectedLabelFits(select)
})

test('the current page keeps its fill and accent underline', async ({ page }) => {
  await page.goto('/')
  const current = page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Projects' })
  await expect(current).toHaveAttribute('aria-current', 'page')
  for (const appearance of ['light', 'dark'] as const) {
    await page.getByLabel('Appearance').selectOption(appearance)
    const accent = appearance === 'light' ? LIGHT_PRIMARY : DARK_PRIMARY
    const subtle = appearance === 'light' ? LIGHT_SUBTLE : DARK_SUBTLE
    await expect(current).toHaveCSS('background-color', subtle)
    const shadow = await current.evaluate((element) => {
      const view = element.ownerDocument.defaultView
      if (!view) throw new Error('missing window')
      return view.getComputedStyle(element).boxShadow
    })
    expect(shadow).toContain(accent)
    expect(shadow).toContain('0px -2px 0px 0px')
  }
})

test('the import file control uses the field border and button treatment', async ({ page }) => {
  await page.goto('/data')
  const file = page.getByLabel('Backup file (.json)')
  for (const appearance of ['light', 'dark'] as const) {
    await page.getByLabel('Appearance').selectOption(appearance)
    const border = appearance === 'light' ? LIGHT_CONTROL_BORDER : DARK_CONTROL_BORDER
    const surface = appearance === 'light' ? LIGHT_SURFACE : DARK_SURFACE
    const text = appearance === 'light' ? LIGHT_TEXT : DARK_TEXT
    await expect(file).toHaveCSS('border-top-width', '1px')
    await expect(file).toHaveCSS('border-top-style', 'solid')
    await expect(file).toHaveCSS('border-top-color', border)
    // Later `.field input` wins at the same specificity, so the control keeps the shared 4px corner.
    await expect(file).toHaveCSS('border-radius', '4px')
    const button: {
      minHeight: string
      borderTopWidth: string
      borderTopStyle: string
      borderTopColor: string
      borderRadius: string
      backgroundColor: string
      color: string
    } = await file.evaluate((element) => {
      const view = element.ownerDocument.defaultView
      if (!view) throw new Error('missing window')
      const style = view.getComputedStyle(element, '::file-selector-button')
      return {
        minHeight: style.minHeight,
        borderTopWidth: style.borderTopWidth,
        borderTopStyle: style.borderTopStyle,
        borderTopColor: style.borderTopColor,
        borderRadius: style.borderRadius,
        backgroundColor: style.backgroundColor,
        color: style.color,
      }
    })
    expect(button).toEqual({
      minHeight: '36px',
      borderTopWidth: '1px',
      borderTopStyle: 'solid',
      borderTopColor: border,
      borderRadius: '6px',
      backgroundColor: surface,
      color: text,
    })
  }
})

test('radios use the theme accent and progress uses a readable fill', async ({ page }) => {
  await openDemo(page)
  const progress = page.getByRole('progressbar', { name: 'Sprint work for Sprint 3' })
  const radio = page.getByRole('radio', { name: 'Story' })
  for (const appearance of ['light', 'dark'] as const) {
    await page.getByLabel('Appearance').selectOption(appearance)
    await page.getByRole('button', { name: 'New work item' }).click()
    const accent = appearance === 'light' ? LIGHT_PRIMARY : DARK_PRIMARY
    await expect(radio).toHaveCSS('accent-color', accent)
    await page.getByRole('link', { name: 'Sprints', exact: true }).click()
    const fill = appearance === 'light' ? accent : 'rgb(177, 237, 223)'
    const trackColor = appearance === 'light' ? LIGHT_SUBTLE : DARK_PROGRESS_TRACK
    await expect(progress).toHaveCSS('accent-color', fill)
    await expect(progress).toHaveCSS('background-color', trackColor)
    const ratio = await progress.evaluate((element) => {
      const max = Number(element.getAttribute('max'))
      return Number(element.getAttribute('value')) / max
    })
    expect(ratio).toBeGreaterThan(0.05)
    expect(ratio).toBeLessThan(0.95)
    const painted = await progress.screenshot()
    expect(progressColor(painted, ratio / 2)).toBe(fill)
    expect(progressColor(painted, (ratio + 1) / 2)).toBe(trackColor)
    const track = await progress.evaluate((element) => {
      const view = element.ownerDocument.defaultView
      if (!view) throw new Error('missing window')
      return view.getComputedStyle(element).backgroundColor
    })
    expect(contrast(fill, track)).toBeGreaterThanOrEqual(3)
    if (appearance === 'dark') {
      expect(contrast(track, DARK_SURFACE)).toBeGreaterThanOrEqual(3)
    }
    await expect(page.locator('html')).toHaveCSS('accent-color', accent)
    await page.getByRole('link', { name: 'Board', exact: true }).click()
  }
})

test('secondary text stays readable and panels use quiet borders @smoke', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'add a demo project' }).click()
  const tagline = page.getByText('A small project and bug tracker for a solo developer.')
  const description = page.getByText('Demo data based on SprintLab')
  const list = page.getByRole('list')
  for (const appearance of ['light', 'dark'] as const) {
    await page.getByLabel('Appearance').selectOption(appearance)
    const muted = appearance === 'light' ? LIGHT_MUTED : DARK_MUTED
    const canvas = appearance === 'light' ? LIGHT_CANVAS : DARK_CANVAS
    const surface = appearance === 'light' ? LIGHT_SURFACE : DARK_SURFACE
    const border = appearance === 'light' ? LIGHT_BORDER : DARK_BORDER
    await expect(tagline).toHaveCSS('color', muted)
    await expect(page.locator('body')).toHaveCSS('background-color', canvas)
    expect(contrast(muted, canvas)).toBeGreaterThanOrEqual(4.5)
    await expect(description).toHaveCSS('color', muted)
    await expect(list).toHaveCSS('background-color', surface)
    await expect(list).toHaveCSS('border-top-color', border)
    expect(contrast(muted, surface)).toBeGreaterThanOrEqual(4.5)
    if (appearance === 'dark') {
      const appearanceSelect = page.getByLabel('Appearance')
      await expect(appearanceSelect).toHaveCSS('border-top-color', DARK_CONTROL_BORDER)
      expect(contrast(DARK_CONTROL_BORDER, surface)).toBeGreaterThanOrEqual(3)
      expect(contrast(DARK_CONTROL_BORDER, DARK_CONTROL_HOVER)).toBeGreaterThanOrEqual(3)
      expect(contrast(border, surface)).toBeLessThan(contrast(DARK_CONTROL_BORDER, surface))
    }
  }
})

test('disclosure summaries and board columns keep the dark secondary colors @smoke', async ({ page }) => {
  await openDemo(page)
  const summary = page.locator('.sprint-actions summary')
  const column = page.getByRole('region', { name: /^In Progress/ })
  for (const appearance of ['light', 'dark'] as const) {
    await page.getByLabel('Appearance').selectOption(appearance)
    const hover = appearance === 'light' ? LIGHT_SUBTLE : DARK_CONTROL_HOVER
    const accent = appearance === 'light' ? LIGHT_PRIMARY : DARK_PRIMARY
    const subtle = appearance === 'light' ? LIGHT_SUBTLE : DARK_SUBTLE
    const border = appearance === 'light' ? LIGHT_BORDER : DARK_BORDER
    await page.getByRole('link', { name: 'Sprints', exact: true }).click()
    await summary.hover()
    await expect(summary).toHaveCSS('background-color', hover)
    await expect(summary).toHaveCSS('color', accent)
    expect(contrast(accent, hover)).toBeGreaterThanOrEqual(4.5)
    await page.getByRole('link', { name: 'Board', exact: true }).click()
    await expect(column).toHaveCSS('background-color', subtle)
    await expect(column).toHaveCSS('border-top-color', border)
  }
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  await page.mouse.move(0, 0)
  await expect(summary).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
})

test('dark mode uses recessed sprint panels and raised work cards @smoke', async ({ page }) => {
  await openDemo(page)
  const sprint = page.getByRole('region', { name: 'Sprints', exact: true })
  const card = page.locator('.card').first()
  await expect(card).toBeVisible()

  await page.getByLabel('Appearance').selectOption('light')
  await expect(card).toHaveCSS('background-color', LIGHT_SURFACE)
  await expect(card).toHaveCSS('border-top-color', LIGHT_BORDER)
  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  await expect(sprint).toHaveCSS('background-color', LIGHT_SURFACE)
  await expect(sprint).toHaveCSS('border-top-color', LIGHT_BORDER)

  await page.getByLabel('Appearance').selectOption('dark')
  await expect(sprint).toHaveCSS('background-color', DARK_SUBTLE)
  await expect(page.locator('body')).toHaveCSS('background-color', DARK_CANVAS)
  await expect(sprint).toHaveCSS('border-top-color', DARK_BORDER)
  await page.getByRole('link', { name: 'Board', exact: true }).click()
  await expect(card).toHaveCSS('background-color', DARK_SURFACE)
  await expect(card).toHaveCSS('border-top-color', DARK_BORDER)
  expect(contrast(DARK_SUBTLE, DARK_CANVAS)).toBeGreaterThan(1)
  expect(contrast(DARK_SURFACE, DARK_CANVAS)).toBeGreaterThan(contrast(DARK_SUBTLE, DARK_CANVAS))
})

test('an unhovered danger button keeps its resting fill', async ({ page }) => {
  await openDemo(page)
  await page.getByRole('button', { name: 'Delete project', exact: true }).click()
  const danger = page.getByRole('button', { name: 'Delete project', exact: true })
  await page.getByLabel('Appearance').selectOption('light')
  await page.mouse.move(0, 0)
  await expect(danger).toHaveCSS('background-color', LIGHT_DANGER)
  await expect(danger).toHaveCSS('color', WHITE)
  await expect(danger).toHaveCSS('filter', 'none')
  await page.getByLabel('Appearance').selectOption('dark')
  await page.mouse.move(0, 0)
  await expectReadable(danger, DARK_DANGER_TEXT, DARK_DANGER)
  await expect(danger).toHaveCSS('filter', 'none')
})
