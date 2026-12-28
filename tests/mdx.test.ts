import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSession, createAgent } from '../examples/commerce/server'
import { config, scripted, operate, report } from './pi-stream'
import { markdown, paths } from '../examples/commerce/routes'
import { browserRenderer } from 'ai-gui/react'
import { createRenderChannel } from 'ai-gui/server'
import { ServerResponse, IncomingMessage } from 'node:http'
import { Socket } from 'node:net'

test('每个路由在浏览器与服务端输出相同 Markdown，页面数据可序列化', async () => {
  for (const path of paths) {
    const session = createSession()
    const { snapshot } = session
    if (path !== '/') await session.execute('open("' + path + '")', snapshot.version, '测试')
    const { markdown: expected, ...data } = snapshot
    assert.equal(data.page.path, path)
    const local = browserRenderer(new EventTarget() as EventSource, assert.fail, markdown)
    const result = local.render(JSON.parse(JSON.stringify(data)))
    assert.equal(result.markdown, expected)
    assert.doesNotMatch(result.markdown, /<Location|<Filters|<Dialog|\u0000/)
  }
})

test('Pi 请求客户端输出，增量只引用此前观察过的版本', async () => {
  const session = createSession()
  const { snapshot } = session
  await session.execute('open("/customers")', snapshot.version, '测试')
  const agent = createAgent(session, () => {}, config, scripted([
    operate('张三/编辑', ['城市', '杭州']), operate('保存'), report('info', '已核对'),
  ]))
  const pages = new Map<number, string>()
  const bases: (number | undefined)[] = []
  const initial = snapshot.version
  await agent.run('修改城市并核对', async (version, baseVersion) => {
    bases.push(baseVersion)
    assert.equal(snapshot.version, version)
    const page = JSON.parse(JSON.stringify(snapshot.page))
    const base = baseVersion === undefined ? undefined : pages.get(baseVersion)
    pages.set(version, markdown(page, version))
    return markdown(page, version, base)
  })
  assert.deepEqual(bases, [undefined, undefined, initial])
  assert.deepEqual(agent.status.rounds.map(r => r.mode), ['full', 'full', 'delta'])
  assert.match(agent.status.rounds[2].markdown, /未变行/)
})

test('客户端返回错误内容时，在模型收到数据前中止', async () => {
  const session = createSession()
  let called = false
  const agent = createAgent(session, () => {}, config, scripted(() => {
    called = true
    return operate(1)
  }))
  await agent.run('打开页面', async () => '# 过期页面')
  assert.equal(called, false)
  assert.equal(agent.status.outcome, 'error')
  assert.match(session.snapshot.entries.at(-1)!.message, /客户端渲染失败/)
})

test('渲染响应须匹配请求和版本，断线释放等待中的请求', async () => {
  const channel = createRenderChannel()
  const stream = new ServerResponse(new IncomingMessage(new Socket()))
  let payload = ''
  stream.write = (chunk: string) => { payload = chunk; return true }
  channel.attach(stream, 'snapshot')
  const id = payload.split('data: ')[1].split('\n')[0]
  const render = channel.renderer(id)!
  const result = render(3)
  const { request } = JSON.parse(payload.split('data: ')[1])
  assert.equal(channel.receive('wrong', 3, 'x'), false)
  assert.equal(channel.receive(request, 2, 'x'), false)
  assert.equal(channel.receive(request, 3, 'md'), true)
  assert.equal(await result, 'md')
  assert.equal(channel.receive(request, 3, 'x'), false)
  const pending = render(4)
  stream.emit('close')
  await assert.rejects(pending, /未收到/)
  assert.equal(channel.renderer(id), undefined)
})
