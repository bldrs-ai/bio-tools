import {expect, test} from '@playwright/test'

const fixture = (name) => new URL(`./fixtures/${name}`, import.meta.url).pathname

test.beforeEach(async ({page}) => {
  await page.goto('/xenobot/')
})

test('shows a design as one cube per voxel, with a legend and colour modes', async ({page}) => {
  await page.locator('#vxa-file').setInputFiles(fixture('tiny.vxa'))
  await expect(page.locator('#count')).toHaveText('3 voxels')
  await expect(page.locator('#legend li')).toHaveCount(3)
  await expect(page.locator('#legend')).toContainText('Active+: contractile, ciliated')
  await expect(page.locator('#legend')).toContainText('Soft & Passive: passive')
  await expect(page.locator('#playback')).toBeHidden()

  await page.locator('#color-mode').selectOption('phaseOffset')
  await expect(page.locator('#ramp-box')).toBeVisible()
  await page.locator('#color-mode').selectOption('material')
  await expect(page.locator('#ramp-box')).toBeHidden()
})

test('plays a history and advances the frame label', async ({page}) => {
  await page.locator('#history-file').setInputFiles(fixture('tiny.history'))
  await expect(page.locator('#playback')).toBeVisible()
  await expect(page.locator('#frame-label')).toContainText('Frame 1 / 3')
  await expect(page.locator('#count')).toHaveText('2 voxels')

  // The fixture spans 20 ms of sim time; at 0.1x that is 0.2 s of wall time.
  await page.locator('#speed').selectOption('0.1')
  await page.getByRole('button', {name: 'Play'}).click()
  await expect(page.locator('#frame-label')).toContainText('Frame 3 / 3')
  await expect(page.locator('#count')).toHaveText('0 voxels')
  // It stopped at the end.
  await expect(page.getByRole('button', {name: 'Play'})).toBeVisible()
})

test('the scrubber picks a frame, and the instance count follows it', async ({page}) => {
  await page.locator('#history-file').setInputFiles(fixture('tiny.history'))
  await page.locator('#scrub').fill('1')
  await expect(page.locator('#frame-label')).toContainText('Frame 2 / 3')
  await expect(page.locator('#count')).toHaveText('1 voxels')
})

test('says what is wrong with a bad file', async ({page}) => {
  await page.locator('#vxa-file').setInputFiles({name: 'bad.vxa', mimeType: 'text/xml', buffer: Buffer.from('<VXA></VXA>')})
  await expect(page.getByRole('alert')).toContainText('bad.vxa')
})
