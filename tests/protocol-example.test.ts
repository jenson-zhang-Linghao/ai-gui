import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { MarkdownBrowser } from '@linghao-ai/markdown-browser'
import { listen } from '../examples/shared/fixture-server'

const example = readFileSync(new URL('../docs/protocol/example.md', import.meta.url), 'utf8')
function blocks(language: string) {
  return example.split('```' + language + '\n').slice(1).map(part => part.split('\n```')[0])
}
function message(block: string) {
  const [head, ...body] = block.split('\n\n')
  const [line, ...headers] = head.split('\n')
  return { line, headers: Object.fromEntries(headers.map(h => h.split(': '))), body: body.join('\n\n') }
}

test('协议文档中的 HTTP 往返与解释器一致，包括校验失败后更换 view', async t => {
  const exchange = blocks('http').map(message)
  const visible = blocks('md')
  assert.equal(exchange.length, 8)
  const received: ReturnType<typeof message>[] = []
  const api = await listen(async (req, res) => {
    const headers: Record<string, string> = { Accept: req.headers.accept ?? '' }
    if (req.headers['content-type']) headers['Content-Type'] = req.headers['content-type']
    let body = ''
    for await (const chunk of req) body += chunk
    const response = exchange[received.length * 2 + 1]
    received.push({ line: req.method + ' ' + req.url + ' HTTP/' + req.httpVersion, headers, body })
    res.writeHead(Number(response.line.split(' ')[1]), response.headers)
    res.end(response.body)
  })
  t.after(api.close)
  const browser = new MarkdownBrowser({ url: api.origin })
  assert.equal(await browser.read(), visible[0])
  assert.equal((await browser.click(4)).page.markdown, visible[1])
  const failure = await browser.submit(3, { name: '' })
  assert.equal(failure.ok, false)
  assert.equal(failure.message, '姓名为必填项')
  assert.equal(browser.markdown, visible[1])
  const saved = await browser.submit(3, { name: '张三丰' })
  assert(saved.ok)
  assert.match(saved.page.markdown, /101 张三丰/)
  assert.equal(received.length, 4)
  for (const [index, actual] of received.entries()) {
    const expected = exchange[index * 2]
    assert.equal(actual.line, expected.line)
    assert.deepEqual(actual.headers, expected.headers)
    assert.deepEqual(actual.body && JSON.parse(actual.body), expected.body && JSON.parse(expected.body))
  }
})
