import { expect, test, type Locator, type Page } from '@playwright/test'

// @covers src/index.css
// @covers src/features/projects/**
// @covers src/features/sprints/**
// @covers src/features/workItems/**

const LIGHT = {
  text: 'rgb(28, 25, 21)',
  canvas: 'rgb(243, 239, 230)',
  surface: 'rgb(255, 253, 248)',
  subtle: 'rgb(239, 232, 219)',
  primary: 'rgb(14, 79, 66)',
  primaryText: 'rgb(255, 253, 248)',
  primaryHover: 'rgb(10, 60, 50)',
  danger: 'rgb(159, 29, 29)',
  dangerHover: 'rgb(122, 21, 21)',
}

const DARK = {
  text: 'rgb(233, 237, 244)',
  canvas: 'rgb(17, 19, 24)',
  surface: 'rgb(30, 35, 44)',
  controlHover: 'rgb(41, 47, 58)',
  primary: 'rgb(158, 224, 210)',
  primaryText: 'rgb(17, 19, 24)',
  primaryHover: 'rgb(201, 243, 234)',
  danger: 'rgb(255, 180, 169)',
  dangerHover: 'rgb(255, 208, 200)',
  dangerText: 'rgb(53, 20, 17)',
}

async function expectPrimary(button: Locator, background: string, text: string) {
  await expect(button).toHaveClass(/button-primary/)
  await expect(button).toHaveCSS('background-color', background)
  await expect(button).toHaveCSS('color', text)
  await expect(button).toHaveCSS('border-top-color', background)
  await expect(button).toHaveCSS('font-weight', '600')
  await expect(button).toHaveCSS('border-radius', '8px')
}

async function openDemo(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'add a demo project' }).click()
  await page.getByRole('link', { name: 'SprintLab (demo)' }).click()
}

test('palette, type, and primary buttons follow light and dark', { tag: '@smoke' }, async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')

  await expect(page.locator('body')).toHaveCSS('color', LIGHT.text)
  await expect(page.locator('body')).toHaveCSS('background-color', LIGHT.canvas)
  await expect(page.locator('body')).toHaveCSS('font-family', /Avenir Next/)
  await expect(page.locator('html')).toHaveCSS('accent-color', LIGHT.primary)

  const title = page.getByRole('heading', { name: 'SprintLab', level: 1 })
  await expect(title).toHaveCSS('text-wrap', 'balance')
  const tracking = Number(await page.evaluate(`(() => {
    const style = getComputedStyle(document.querySelector('h1'))
    return Number.parseFloat(style.letterSpacing) / Number.parseFloat(style.fontSize)
  })()`))
  expect(tracking).toBeCloseTo(-0.02, 2)

  const current = page.getByRole('link', { name: 'Projects', exact: true })
  await expect(current).toHaveCSS('box-shadow', /inset/)
  await expect(current).toHaveCSS('box-shadow', /rgb\(14,\s*79,\s*66\)/)

  const newProject = page.getByRole('button', { name: 'New project' })
  await expectPrimary(newProject, LIGHT.primary, LIGHT.primaryText)
  await newProject.hover()
  await expect(newProject).toHaveCSS('background-color', LIGHT.primaryHover)
  await expect(newProject).toHaveCSS('color', LIGHT.primaryText)
  await page.mouse.move(0, 0)

  await page.getByLabel('Appearance').selectOption('dark')
  await expect(page.locator('body')).toHaveCSS('color', DARK.text)
  await expect(page.locator('body')).toHaveCSS('background-color', DARK.canvas)
  await expect(page.locator('html')).toHaveCSS('accent-color', DARK.primary)
  await expect(current).toHaveCSS('box-shadow', /rgb\(158,\s*224,\s*210\)/)
  await expectPrimary(newProject, DARK.primary, DARK.primaryText)
  await newProject.hover()
  await expect(newProject).toHaveCSS('background-color', DARK.primaryHover)
  await expect(newProject).toHaveCSS('color', DARK.primaryText)
  await page.mouse.move(0, 0)

  await page.getByLabel('Appearance').selectOption('light')
  await newProject.click()
  const createProject = page.getByRole('button', { name: 'Create project' })
  const cancel = page.getByRole('button', { name: 'Cancel', exact: true })
  await expectPrimary(createProject, LIGHT.primary, LIGHT.primaryText)
  await expect(cancel).toHaveCSS('background-color', LIGHT.surface)
  await cancel.hover()
  await expect(cancel).toHaveCSS('background-color', LIGHT.subtle)
  await cancel.click()

  await page.getByLabel('Appearance').selectOption('dark')
  await page.getByRole('button', { name: 'New project' }).click()
  await expectPrimary(page.getByRole('button', { name: 'Create project' }), DARK.primary, DARK.primaryText)
  const darkCancel = page.getByRole('button', { name: 'Cancel', exact: true })
  await expect(darkCancel).toHaveCSS('background-color', DARK.surface)
  await darkCancel.hover()
  await expect(darkCancel).toHaveCSS('background-color', DARK.controlHover)
})

test('sprint and work-item primary actions and destructive confirm keep their colors', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await openDemo(page)

  const newItem = page.getByRole('button', { name: 'New work item' })
  await expectPrimary(newItem, LIGHT.primary, LIGHT.primaryText)
  await newItem.click()
  await expectPrimary(page.getByRole('button', { name: 'Create work item' }), LIGHT.primary, LIGHT.primaryText)
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()

  await page.getByRole('link', { name: 'Sprints', exact: true }).click()
  await page.getByRole('button', { name: 'New sprint' }).click()
  await expectPrimary(page.getByRole('button', { name: 'Create sprint' }), LIGHT.primary, LIGHT.primaryText)
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()

  await page.getByText('Sprint actions', { exact: true }).click()
  await page.getByRole('button', { name: 'Complete Sprint 3', exact: true }).click()
  const complete = page.getByRole('button', { name: 'Complete sprint', exact: true })
  await expectPrimary(complete, LIGHT.primary, LIGHT.primaryText)
  await complete.hover()
  await expect(complete).toHaveCSS('background-color', LIGHT.primaryHover)
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()

  await page.getByRole('button', { name: 'Add review and retro for Sprint 3' }).click()
  await expectPrimary(page.getByRole('button', { name: 'Save review and retro' }), LIGHT.primary, LIGHT.primaryText)
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()

  await page.getByRole('link', { name: 'Board', exact: true }).click()
  await page.getByRole('button', { name: 'Delete project', exact: true }).click()
  const destroy = page.getByRole('button', { name: 'Delete project', exact: true })
  await expect(destroy).toHaveClass(/danger-button/)
  await expect(destroy).toHaveCSS('background-color', LIGHT.danger)
  await expect(destroy).toHaveCSS('color', 'rgb(255, 255, 255)')
  await destroy.hover()
  await expect(destroy).toHaveCSS('background-color', LIGHT.dangerHover)
  await expect(destroy).toHaveCSS('border-top-color', LIGHT.dangerHover)
  await expect(destroy).toHaveCSS('color', 'rgb(255, 255, 255)')
  await page.mouse.move(0, 0)
  await page.getByLabel('Appearance').selectOption('dark')
  await expect(destroy).toHaveCSS('background-color', DARK.danger)
  await expect(destroy).toHaveCSS('color', DARK.dangerText)
  await destroy.hover()
  await expect(destroy).toHaveCSS('background-color', DARK.dangerHover)
  await expect(destroy).toHaveCSS('color', DARK.dangerText)
})
