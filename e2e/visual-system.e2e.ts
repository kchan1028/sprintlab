// Source areas this spec covers, read by the agent-pipeline test map:
// @covers src/index.css
import { devices, expect, test, type Locator, type Page } from '@playwright/test'

const WHITE = 'rgb(255, 255, 255)'
const INK = 'rgb(17, 24, 32)'
const LIGHT_TEXT = 'rgb(31, 35, 40)'
const DARK_TEXT = 'rgb(230, 237, 243)'
const LIGHT_PRIMARY = 'rgb(9, 105, 218)'
const LIGHT_PRIMARY_HOVER = 'rgb(5, 80, 174)'
const DARK_PRIMARY = 'rgb(143, 197, 255)'
const DARK_PRIMARY_HOVER = 'rgb(197, 228, 255)'
const DANGER = 'rgb(180, 35, 48)'
const DANGER_HOVER = 'rgb(142, 27, 38)'
const LIGHT_SUBTLE = 'rgb(246, 248, 250)'
const DARK_SUBTLE = 'rgb(26, 36, 48)'
const LIGHT_SURFACE = 'rgb(255, 255, 255)'
const DARK_SURFACE = 'rgb(17, 24, 32)'
const LIGHT_BORDER = 'rgb(140, 149, 159)'
const DARK_BORDER = 'rgb(122, 139, 159)'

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

test('primary and danger labels stay readable on hover @smoke', async ({ page }) => {
  await page.goto('/')
  const primary = page.getByRole('button', { name: 'New project' })
  await page.getByLabel('Appearance').selectOption('light')
  await primary.hover()
  await expectReadable(primary, WHITE, LIGHT_PRIMARY_HOVER)
  await page.getByLabel('Appearance').selectOption('dark')
  await primary.hover()
  await expectReadable(primary, INK, DARK_PRIMARY_HOVER)

  await page.getByRole('button', { name: 'add a demo project' }).click()
  await page.getByRole('link', { name: 'SprintLab (demo)' }).click()
  await page.getByRole('button', { name: 'Delete project', exact: true }).click()
  const danger = page.getByRole('button', { name: 'Delete project', exact: true })
  await page.getByLabel('Appearance').selectOption('light')
  await danger.hover()
  await expectReadable(danger, WHITE, DANGER_HOVER)
  await page.getByLabel('Appearance').selectOption('dark')
  await danger.hover()
  await expectReadable(danger, WHITE, DANGER_HOVER)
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
    await expect(primary).toHaveCSS('color', WHITE)
    await page.getByLabel('Appearance').selectOption('dark')
    await primary.hover()
    expect(await primary.evaluate((element) => element.matches(':hover'))).toBe(true)
    await expect(primary).toHaveCSS('background-color', DARK_PRIMARY)
    await expect(primary).toHaveCSS('color', INK)
  } finally {
    await context.close()
  }
})

test('a press scales a button unless reduced motion is on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/')
  const primary = page.getByRole('button', { name: 'New project' })
  await primary.hover()
  await page.mouse.down()
  await expect(primary).toHaveCSS('scale', '0.97')
  await page.mouse.move(0, 0)
  await page.mouse.up()
  await expect(primary).toHaveCSS('scale', 'none')

  const textButton = page.getByRole('button', { name: 'add a demo project' })
  await textButton.hover()
  await page.mouse.down()
  await expect(textButton).toHaveCSS('scale', 'none')
  await page.mouse.move(0, 0)
  await page.mouse.up()

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await primary.hover()
  await page.mouse.down()
  await expect(primary).toHaveCSS('scale', 'none')
  await page.mouse.move(0, 0)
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
    const border = appearance === 'light' ? LIGHT_BORDER : DARK_BORDER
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

test('radios and progress use the accent color', async ({ page }) => {
  await openDemo(page)
  const progress = page.getByRole('progressbar', { name: 'Sprint work for Sprint 3' })
  await page.getByRole('button', { name: 'New work item' }).click()
  const radio = page.getByRole('radio', { name: 'Story' })
  for (const appearance of ['light', 'dark'] as const) {
    await page.getByLabel('Appearance').selectOption(appearance)
    const accent = appearance === 'light' ? LIGHT_PRIMARY : DARK_PRIMARY
    await expect(radio).toHaveCSS('accent-color', accent)
    await expect(progress).toHaveCSS('accent-color', accent)
    await expect(page.locator('html')).toHaveCSS('accent-color', accent)
  }
})

test('an unhovered danger button keeps its resting fill', async ({ page }) => {
  await openDemo(page)
  await page.getByRole('button', { name: 'Delete project', exact: true }).click()
  const danger = page.getByRole('button', { name: 'Delete project', exact: true })
  await page.getByLabel('Appearance').selectOption('light')
  await page.mouse.move(0, 0)
  await expect(danger).toHaveCSS('background-color', DANGER)
  await expect(danger).toHaveCSS('color', WHITE)
  await expect(danger).toHaveCSS('filter', 'none')
})
