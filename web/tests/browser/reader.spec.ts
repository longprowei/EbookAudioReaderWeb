import { test, expect, type Page } from '@playwright/test'
import iconv from 'iconv-lite'
import { makeEpub, novel } from '../epubFixture'
const headers = { 'X-Folio-Request': '1' }
async function signIn(page: Page) {
  await page.getByRole('button', { name: 'Voice studio', exact: true }).click()
  await page.getByLabel('Owner password').fill('test-owner-access-only')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible()
}
async function pick(page: Page, text: string, title = '游记') {
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await page.getByRole('button', { name: 'Import Book' }).click()
  await page
    .locator('input[type=file]')
    .setInputFiles({
      name: title + '.txt',
      mimeType: 'text/plain',
      buffer: iconv.encode(text, 'gb18030'),
    })
  await expect(
    page.getByRole('heading', { name: title, exact: true }),
  ).toBeVisible()
}
async function listen(page: Page, text: string) {
  await page.getByRole('button', { name: text, exact: true }).click()
  await page.getByRole('button', { name: 'Listen from here' }).click()
}
test('import, select, advance, pause, read ahead and replay offline without a provider call', async ({
  page,
  context,
  request,
}) => {
  const calls = async () =>
    Number(await (await request.get('/fixture/calls')).text())
  const before = await calls()
  const sent: string[] = []
  page.on('request', (r) => {
    if (r.url().endsWith('/api/narrate')) sent.push(r.postDataJSON().text)
  })
  await page.goto('/')
  await expect(page).toHaveTitle('Ink & Echo · Ebook Audio Reader')
  await expect(page.locator('.brand b')).toHaveText('Ink & Echo')
  await signIn(page)
  await pick(
    page,
    '第一章 小桥\n留下这段。\n先听雨声。\n再听松涛。\n第二章 海边\n远处是海。',
  )
  expect(await calls()).toBe(before)
  await listen(page, '先听雨声。')
  await expect(page.locator('.speaking')).toContainText('先听雨声。')
  await expect(page.locator('.speaking')).toContainText('再听松涛。')
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.getByLabel('Current chapter').selectOption('1')
  await expect(page.getByText('Paused', { exact: true })).toBeVisible()
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'Reader', exact: true }).click()
  await expect(page.getByLabel('Current chapter')).toHaveValue('1')
  await page
    .getByRole('button', { name: 'Resume listening', exact: true })
    .click()
  await expect(
    page.getByRole('button', { name: 'Pause', exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await page.getByLabel('Current chapter').selectOption('0')
  await listen(page, '先听雨声。')
  await expect(page.locator('.speaking')).toContainText('先听雨声。')
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  expect(sent).toEqual(['先听雨声。', '再听松涛。'])
  expect(await calls()).toBe(before + 2)
  await listen(page, '留下这段。')
  await expect(page.locator('.playbar').getByRole('status')).toContainText(
    'no saved audio',
  )
})

test('a late response cannot replace the newly selected paragraph', async ({
  page,
}) => {
  await page.goto('/')
  await signIn(page)
  await pick(page, '第一章\n旧的段落。\n新的段落。')
  // Hold a completed response even if its caller aborts. This exercises the
  // generation guard separately from the browser's transport cancellation.
  await page.evaluate(() => {
    const original = window.fetch.bind(window)
    window.fetch = async (input, init) => {
      if (input !== '/api/narrate' || JSON.parse(String(init?.body)).text !== '旧的段落。')
        return original(input, init)
      const response = await original(input, { ...init, signal: undefined })
      await new Promise<void>(resolve => { window.addEventListener('release-old', () => resolve(), { once: true })
        document.documentElement.dataset.oldResponseReady = 'yes'
      })
      return response
    }
  })
  await listen(page, '旧的段落。')
  await expect(page.locator('html')).toHaveAttribute('data-old-response-ready', 'yes')
  await listen(page, '新的段落。')
  await expect(page.locator('.speaking')).toContainText('新的段落。')
  await page.evaluate(() => dispatchEvent(new Event('release-old')))
  await expect(page.getByRole('status')).toHaveText('End of book.')
  await expect(page.locator('.speaking')).toHaveCount(0)
})

test('preview requires owner login, plays one sample, and provider failure is recoverable', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Voice studio', exact: true }).click()
  await page.getByRole('button', { name: 'Preview voice' }).click()
  await expect(page.getByRole('status')).toContainText('Sign in')
  await signIn(page)
  await page.getByLabel('Language', { exact: true }).selectOption('English')
  const req = page.waitForRequest((r) => r.url().endsWith('/api/narrate'))
  await page.getByRole('button', { name: 'Preview voice' }).click()
  expect((await req).postDataJSON().voice).toBe('en-US-Wavenet-F')
  await expect(page.getByRole('status')).toContainText('Preview complete')
  await pick(page, '第一章\n模拟故障。\n再次尝试。')
  await listen(page, '模拟故障。')
  await expect(page.getByRole('status')).toContainText(
    'Cloud narration is unavailable',
  )
  await listen(page, '再次尝试。')
  await expect(page.locator('.speaking')).toContainText('再次尝试。')
})

test('EPUB import is local, preserves TXT and plays across chapters with offline replay', async ({
  page,
  context,
}) => {
  const sent: { text: string; voice: string }[] = []
  const external: string[] = []
  context.on('request', (request) => {
    if (request.url().startsWith('https://example.invalid'))
      external.push(request.url())
    if (request.url().endsWith('/api/narrate'))
      sent.push(request.postDataJSON())
  })
  await page.goto('/')
  await signIn(page)
  await pick(page, '第一章 茶\n清晨。\n第二章 雨\n雨后。')
  await page.getByLabel('Current chapter').selectOption('1')
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await page.getByRole('button', { name: 'Import Book' }).click()
  const input = page.locator('input[type=file]')
  await input.setInputFiles({
    name: 'bad.epub',
    mimeType: 'application/epub+zip',
    buffer: Buffer.from('broken'),
  })
  await expect(page.getByRole('alert')).toContainText('damaged')
  const file = await makeEpub(novel(3))
  await input.setInputFiles({
    name: file.name,
    mimeType: file.type,
    buffer: Buffer.from(await file.arrayBuffer()),
  })
  await expect(
    page.getByRole('heading', { name: '四季', exact: true }),
  ).toBeVisible()
  await expect(page.getByText('Test Author · Chinese · EPUB')).toBeVisible()
  expect(sent).toEqual([])
  expect(external).toEqual([])
  await listen(page, '春風吹來。')
  await expect(page.locator('.speaking')).toContainText('春風吹來。')
  await expect(page.getByRole('button', { name: 'Show passage' })).toBeVisible()
  await page.getByRole('button', { name: 'Show passage' }).click()
  await expect(page.locator('.speaking')).toContainText('夏日的陽光。')
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.getByLabel('Current chapter').selectOption('2')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await context.setOffline(true)
  await page.reload()
  const card = page.locator('.book-card').filter({ hasText: '四季' })
  await expect(card).toContainText('EPUB')
  await expect(card.locator('img')).toHaveJSProperty('naturalWidth', 1)
  await card.click()
  await expect(page.getByLabel('Current chapter')).toHaveValue('2')
  await page.getByRole('button', { name: 'Resume listening' }).click()
  await expect(
    page.getByRole('button', { name: 'Pause', exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  expect(sent).toEqual([
    { text: '春風吹來。', voice: 'cmn-CN-Wavenet-A' },
    { text: '夏日的陽光。', voice: 'cmn-CN-Wavenet-A' },
  ])
  await page.getByRole('button', { name: 'Library', exact: true }).click()
  await page.locator('.book-card').filter({ hasText: '游记' }).click()
  await expect(page.getByLabel('Current chapter')).toHaveValue('1')
  await expect(page.getByText('雨后。')).toBeVisible()
})

test('API rejects unauthenticated, cross-origin-form, oversized, unsupported and over-budget requests', async ({
  request,
}) => {
  const data = { text: '测试。', voice: 'cmn-CN-Wavenet-A' }
  const send = (body: typeof data) =>
    request.post('/api/narrate', { data: body, headers })
  const calls = async () =>
    Number(await (await request.get('/fixture/calls')).text())
  const before = await calls()
  expect((await send(data)).status()).toBe(401)
  expect(
    (
      await request.post('/api/session', {
        data: { password: 'test-owner-access-only' },
      })
    ).status(),
  ).toBe(403)
  expect(
    (
      await request.post('/api/session', {
        headers,
        data: { password: 'test-owner-access-only' },
      })
    ).status(),
  ).toBe(204)
  expect((await send({ ...data, voice: 'invalid' })).status()).toBe(400)
  expect((await send({ ...data, text: '文'.repeat(401) })).status()).toBe(400)
  expect(await calls()).toBe(before)
  expect((await send({ ...data, text: 'a'.repeat(1200) })).status()).toBe(200)
  expect((await send({ ...data, text: 'a'.repeat(1000) })).status()).toBe(429)
  expect(await calls()).toBe(before + 1)
})

test('server bounds the narration request rate before synthesis', async ({
  request,
}) => {
  await request.post('/api/session', {
    headers,
    data: { password: 'test-owner-access-only' },
  })
  const statuses = []
  for (let i = 0; i < 21; i++)
    statuses.push(
      (
        await request.post('/api/narrate', {
          headers,
          data: { voice: 'unsupported', text: 'x' },
        })
      ).status(),
    )
  expect(statuses).toContain(429)
})
