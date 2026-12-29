import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { startDemo } from './server.mjs'

test('两个真实来源共享 MarkdownBrowser 页面，双方可操作，重载不重放业务写入', { timeout: 30000 }, async t => {
  const demo = await startDemo()
  t.after(demo.close)
  const browser = await chromium.launch({ channel: process.env.BRIDGE_BROWSER })
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  const errors = [], requests = []
  page.on('pageerror', e => errors.push(e.message))
  const failures = []
  page.on('response', res => {
    if (res.status() >= 400) failures.push([res.url(), res.status()])
  })
  page.on('request', req => {
    const url = new URL(req.url())
    if (url.pathname.startsWith('/ai/')) requests.push({
      url: req.url(), method: req.method(), parent: req.frame() === page.mainFrame(),
      body: req.postDataJSON(),
    })
  })
  await page.addInitScript(() => {
    window.messages = []
    window.addEventListener('message', e => {
      if (e.data?.protocol === 'mdui-bridge') window.messages.push(e.data)
    })
  })
  await page.goto(demo.host)
  const frame = page.frameLocator('iframe')
  await page.getByText('已连接').waitFor()
  await frame.getByText('星河商贸').waitFor()
  assert.notEqual(demo.app, demo.host)
  assert.equal(new URL(page.frames()[1].url()).origin, demo.app)
  assert.equal(await page.evaluate(() => document.querySelector('iframe').contentDocument), null)
  await page.locator('#open').click()
  await frame.getByText('林晓', { exact: false }).last().waitFor()
  await page.locator('#highlight').click()
  await frame.locator('input.highlight').waitFor()
  await page.locator('#focus').click()
  await frame.locator('input:focus').waitFor()
  await page.locator('#name').fill('苏杭')
  await page.locator('#register button').click()
  await frame.locator('li').filter({ hasText: '苏杭' }).waitFor()
  if (process.env.BRIDGE_SCREENSHOT) await page.screenshot({ path: process.env.BRIDGE_SCREENSHOT, fullPage: true })
  await frame.locator('input').fill('张扬')
  await frame.locator('form button').click()
  await page.locator('#markdown').filter({ hasText: '张扬' }).waitFor()
  await frame.locator('li').filter({ hasText: '张扬' }).waitFor()
  assert.equal(await page.locator('#version').textContent(), await frame.locator('#version').textContent())
  assert.deepEqual(requests.map(r => [r.method, r.url, r.parent]), [
    ['GET', demo.host + '/ai/crm/page', true],
    ...Array(3).fill(['POST', demo.host + '/ai/crm/action', true]),
  ])
  assert.deepEqual(requests.slice(2).map(r => r.body.fields), [{ name: '苏杭' }, { name: '张扬' }])
  const messages = await page.frames()[1].evaluate(() => window.messages)
  assert.ok(messages.some(m => m.type === 'mdui:sync'))
  assert.doesNotMatch(JSON.stringify(messages), /"view"|Authorization|view=|customer\.add/)
  // A frame reload only needs a fresh handshake and a public snapshot.
  const child = page.frames()[1]
  await Promise.all([page.waitForEvent('framenavigated', other => other === child), child.evaluate(() => location.reload())])
  await frame.locator('li').filter({ hasText: '张扬' }).waitFor()
  assert.equal(requests.length, 4)
  await frame.locator('#back').click()
  await frame.locator('#open').waitFor()
  await frame.locator('#open').click()
  await frame.locator('li').filter({ hasText: '张扬' }).waitFor()
  await Promise.all([
    page.waitForResponse(r => r.request().postDataJSON()?.command === 'read()'),
    page.locator('#read').click(),
  ])
  await page.locator('#back').click()
  await frame.locator('#open').waitFor()
  assert.equal(requests[4].body.command, 'back()')
  assert.ok(requests[5].body.action)
  assert.deepEqual(requests.slice(6).map(r => r.body.command), ['read()', 'back()'])
  await page.locator('#open').click()
  await frame.locator('input').fill('张扬')
  await frame.locator('form button').click()
  await frame.getByText(/登记失败/).waitFor()
  assert.equal(await frame.locator('li').count(), 4)
  assert.equal(await frame.locator('input').inputValue(), '张扬')
  assert.deepEqual(failures, [[demo.host + '/ai/crm/action', 400]])
  assert.deepEqual(errors, [])
})
