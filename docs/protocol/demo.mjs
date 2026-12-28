// Run with Node.js 22+ and the two published packages. No model or web browser.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { defineRoutes, definePage, defineApp } from '@linghao-ai/ai-gui'
import { createMiddleware } from '@linghao-ai/ai-gui/server'
import { MarkdownBrowser, parseLine } from '@linghao-ai/markdown-browser'

// AISP server. The page program creates a fresh handler for the current state.
const manifest = defineRoutes({ '/': { title: '设备中心' }, '/lamp': { title: '台灯' } })
const lamp = definePage({
  path: '/lamp', title: '台灯', initialState: () => false,
  onOpen: state => ({ state, message: '打开台灯页面' }),
  onBack: state => ({ state, message: '返回' }),
  render: (state, { Table, Button }) => Table({
    title: '设备', data: [{ id: 7 }], page: 1, pageSize: 1, toolbar: [],
    columns: [{ label: '状态', cell: () => state ? '已点亮' : '已关闭' }],
    actions: () => [Button('切换', () => ({ state: !state, message: '已切换' }), { id: 'lamp.toggle' })],
    onPage: () => ({ state, message: '翻页' }),
  }),
})
const app = defineApp({ manifest, initialState: lamp.initialState, pages: { '/lamp': lamp.describe } })
const handle = createMiddleware(app)
const server = createServer((req, res) => handle(req, res, () => {
  res.writeHead(404)
  res.end()
}))
server.listen(0, '127.0.0.1')
await once(server, 'listening')

// Client. Only the business origin crosses this boundary.
async function run(url) {
  const browser = new MarkdownBrowser({ url, trace: r => console.log(r.method, r.path, r.status, r.body ?? '') })
  await browser.open('/lamp')
  console.log(browser.markdown)
  assert.match(browser.markdown, /已关闭/)
  const links = browser.markdown.split('\n').flatMap(parseLine)
    .filter(t => t.kind === 'click' && !t.blocked && t.label === '切换')
  assert.equal(links.length, 1)
  const result = await browser.click(links[0].ref)
  assert(result.ok, result.message)
  assert.match(result.page.markdown, /已点亮/)
  console.log(result.message, '\n' + result.page.markdown)
}

try {
  await run('http://127.0.0.1:' + server.address().port)
} finally {
  server.close()
}
