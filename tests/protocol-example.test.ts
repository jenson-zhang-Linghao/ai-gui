import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { MarkdownBrowser, prepareAction } from '@linghao-ai/markdown-browser'
import { listen } from '../examples/shared/fixture-server'

const example = readFileSync(new URL('../docs/protocol/example.md', import.meta.url), 'utf8')
function blocks(language: string, source = example) {
  return source.split('```' + language + '\n').slice(1).map(part => part.split('\n```')[0])
}
function message(block: string) {
  const [head, ...body] = block.split('\n\n')
  const [line, ...headers] = head.split('\n')
  return { line, headers: Object.fromEntries(headers.map(h => h.split(': '))), body: body.join('\n\n') }
}

test('兼容性文档 C01–C06 的引用解码、动作类型、字段和版本约束', () => {
  const guide = readFileSync(new URL('../docs/protocol/conformance.md', import.meta.url), 'utf8')
  const { body: page, headers } = message(blocks('http', guide)[0])
  const version = Number(headers['X-Page-Version'])
  const save = { action: 59, fields: { displayName: '张三丰' } }
  assert.deepEqual(prepareAction(page, version, save), JSON.parse(blocks('json', guide)[0]))
  assert.deepEqual(prepareAction(page, version, 'click(83)'), {
    version, view: 'ctx_8', action: 'entry.close', params: {},
  })
  assert.throws(() => prepareAction(page, version, 'click(59)'), /click/)
  assert.throws(() => prepareAction(page, version, { ...save, action: 83 }), /submit/)
  for (const name of ['owner', 'id'])
    assert.throws(() => prepareAction(page, version, { action: 59, fields: { [name]: '42' } }), /字段/)
  const definition = page.split('\n').find(line => line.startsWith('[59]:'))!
  assert.throws(() => prepareAction(page.replace(definition, ''), version, save), /引用缺失/)
  assert.throws(() => prepareAction(page + '\n' + definition, version, save), /重复/)
  assert.throws(() => prepareAction(page.replace('id=635', 'id=635&id=42'), version, save), /参数重复/)
  assert.throws(() => prepareAction(page, version + 1, save), /页面已变化/)
})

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

test('AIML 双表单示例与 AISP 查询报文一致，不能跨表提交', () => {
  const aiml = readFileSync(new URL('../docs/protocol/aiml.md', import.meta.url), 'utf8')
  const aisp = readFileSync(new URL('../docs/protocol/aisp.md', import.meta.url), 'utf8')
  const page = blocks('md', aiml).find(md => md.includes(':::form selection'))!
  const request = blocks('json', aisp).find(json => json.includes('ctx_products'))!
  const fields = { query: '键盘' }
  assert.deepEqual(prepareAction(page, 8, { action: 2, fields }), JSON.parse(request))
  assert.throws(() => prepareAction(page, 8, { action: 4, fields }), /不属于当前表单/)
  assert.throws(() => prepareAction(page, 8, { fields }), /submit/)
})
