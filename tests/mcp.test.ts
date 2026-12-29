import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { test, type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { createMduiMcpServer } from '@linghao-ai/mdui-mcp'
import { createMiddleware } from '@linghao-ai/mdui/server'
import { commerce } from '../examples/commerce/app'
import { filesApp } from '../examples/files/app'
import { listen } from '../examples/shared/fixture-server'

const cli = fileURLToPath(new URL('../packages/mdui-mcp/dist/cli.js', import.meta.url))
const createClient = () => new Client({ name: 'mdui-test', version: '1' })

async function connect(t: TestContext, url: string, token?: string, basePath?: string) {
  const client = createClient()
  const transport = new StdioClientTransport({
    command: process.execPath, args: [cli], stderr: 'pipe',
    env: { MDUI_URL: url, ...(token && { MDUI_TOKEN: token }), ...(basePath && { MDUI_BASE_PATH: basePath }) },
  })
  let stderr = ''
  transport.stderr?.on('data', chunk => { stderr += chunk })
  t.after(async () => {
    await client.close()
    assert.equal(stderr, '')
  })
  await client.connect(transport)
  return client
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}, failure = false) {
  const result = await client.callTool({ name, arguments: args })
  assert.doesNotMatch(JSON.stringify(result), /view=|action:user\.|credential-|Authorization|Bearer |"controls"/)
  const content = result.content
  assert(Array.isArray(content) && content.length === 1 && content[0].type === 'text')
  const text: string = content[0].text
  assert.equal(!!result.isError, failure, text.slice(0, 160))
  return text
}

test('stdio 工具发现、认证、表单范围及两份独立的页面和草稿', async t => {
  const app = createMiddleware(commerce)
  const seen: string[] = []
  const api = await listen((req, res, next) => {
    const auth = req.headers.authorization ?? ''
    if (!['Bearer credential-a', 'Bearer credential-b'].includes(auth)) {
      res.writeHead(401).end('credential-hidden')
      return
    }
    seen.push(auth)
    return app(req, res, next)
  })
  t.after(api.close)
  const [a, b] = await Promise.all(['credential-a', 'credential-b'].map(token => connect(t, api.origin, token)))
  const { tools } = await a.listTools()
  assert.deepEqual(tools.map(tool => tool.name).sort(),
    ['back', 'clear', 'click', 'fill', 'open', 'read', 'reset', 'select', 'submit'])
  assert.doesNotMatch(JSON.stringify(tools), /credential-|MDUI_TOKEN|Authorization/)
  assert.equal(seen.length, 0)
  const [users, menu] = await Promise.all([call(a, 'open', { path: '/users' }), call(b, 'read')])
  assert.match(users, /101 张三.*编辑\]\(click:4\)/)
  assert.match(menu, /# 功能菜单/)
  assert.equal(seen.filter(x => x === 'Bearer credential-a').length, 2)
  assert.equal(seen.filter(x => x === 'Bearer credential-b').length, 1)
  assert.match(await call(a, 'click', { ref: 4 }), /保存\]\(submit:3\)/)
  await call(b, 'click', { ref: 5 })
  await call(b, 'click', { ref: 4 })
  const count = seen.length
  await call(a, 'fill', { name: 'name', value: '甲', form: 'edit' })
  assert.match(await call(a, 'select', { name: 'role', value: '访客' }), /本地草稿/)
  assert.match(await call(b, 'clear', { name: 'name' }), /姓名 = ""/)
  assert.match(await call(b, 'reset', { form: 'edit' }), /姓名 = "张三"/)
  await call(a, 'submit', { ref: 3, fields: { id: 102 } }, true)
  await call(a, 'click', { ref: 3 }, true)
  await call(a, 'submit', { ref: 4 }, true)
  await call(a, 'fill', { name: 'role', value: '管理员' }, true)
  await call(a, 'open', { path: '//example.invalid' }, true)
  await call(a, 'click', { ref: 4, headers: { Authorization: 'override' } }, true)
  assert.equal(seen.length, count)
  const saved = await call(a, 'submit', { ref: 3, fields: { name: '张三丰' } })
  assert.match(saved, /101 张三丰 访客/)
  assert.deepEqual(seen.slice(count), ['Bearer credential-a'])
  const rejected = await call(b, 'submit', { ref: 3, fields: { name: '' } }, true)
  assert.match(rejected, /失败 · .*\n\n# 编辑用户/)
  assert.match(await call(b, 'read'), /姓名 = "张三"/)
  assert.match(await call(a, 'submit', { fields: { query: '101' } }), /101 张三丰/)
  assert.match(await call(a, 'back'), /# 功能菜单/)
})

test('stdio 由宿主指定业务接口前缀，工具只传业务路径', async t => {
  const api = await listen(createMiddleware(commerce, { basePath: '/crm/api' }))
  t.after(api.close)
  const client = await connect(t, api.origin, undefined, '/crm/api/')
  assert.match(await call(client, 'open', { path: '/users' }), /101 张三/)
  assert.match(await call(client, 'click', { ref: 4 }), /编辑用户/)
})

test('stdio 未授权或无权限时只返回状态提示，拒绝不合法的启动配置', async t => {
  for (const env of [{}, { MDUI_URL: 'https://credential-a@example.org' },
    { MDUI_URL: 'https://example.org', MDUI_BASE_PATH: '//credential-host' },
    { MDUI_URL: 'https://example.org', MDUI_TOKEN: 'credential-x\nextra' }]) {
    const child = spawnSync(process.execPath, [cli], { env, encoding: 'utf8', timeout: 5000 })
    assert.equal(child.status, 1)
    assert.equal(child.stdout, '')
    assert.match(child.stderr, /MDUI_/)
    assert.doesNotMatch(child.stderr, /credential-/)
  }
  const api = await listen((req, res) => {
    res.writeHead(req.headers.authorization ? 403 : 401).end('credential-private')
  })
  t.after(api.close)
  assert.match(await call(await connect(t, api.origin), 'read', {}, true), /401/)
  assert.match(await call(await connect(t, api.origin, 'credential-b'), 'open', {}, true), /403/)
})

test('stdio 下载后仅返回文件引用，限定在原会话使用，一次提交 multipart', async t => {
  const api = await listen(createMiddleware(filesApp))
  t.after(api.close)
  const [a, b] = await Promise.all([connect(t, api.origin), connect(t, api.origin)])
  for (const client of [a, b]) await call(client, 'open', { path: '/files' })
  const receipt = await call(a, 'click', { ref: 1 })
  assert.match(receipt, /订单模板.txt.*文件引用 file_1/)
  assert.doesNotMatch(receipt, /1001\n1002/)
  const args = { ref: 3, fields: { attachment: 'file_1' } }
  assert.match(await call(b, 'submit', args, true), /未授权/)
  assert.match(await call(a, 'submit', args), /已校验 2 个订单号/)
})

test('同一进程中的两个 MCP Server 分离宿主请求、拒绝并发并隐藏 fetch 异常', async t => {
  let start!: () => void
  let finish!: (response: Response) => void
  const started = new Promise<void>(resolve => { start = resolve })
  const pending = new Promise<Response>(resolve => { finish = resolve })
  async function attach(request: typeof fetch) {
    const [left, right] = InMemoryTransport.createLinkedPair()
    const server = createMduiMcpServer({ url: 'https://example.org', fetch: request })
    const client = createClient()
    t.after(() => client.close())
    await server.connect(left)
    await client.connect(right)
    return client
  }
  const a = await attach(async () => { start(); return pending })
  const b = await attach(async () => { throw Error('credential-private') })
  const first = call(a, 'read')
  await started
  assert.match(await call(a, 'read', {}, true), /等待当前操作/)
  assert.match(await call(b, 'read', {}, true), /无法确认/)
  finish(new Response('# Home\n/ · v1 · view=hidden', {
    headers: { 'Content-Type': 'text/markdown', 'X-Page-Version': '1' },
  }))
  assert.equal(await first, '# Home\n/ · v1')
})
