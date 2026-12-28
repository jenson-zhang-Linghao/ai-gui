import { agentFor } from './agent-fixture'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from '../examples/commerce/server'
import { config, scripted, click, call, report } from './pi-stream'
import { markdown, paths } from '../examples/commerce/routes'

test('每个路由在服务端生成同版本的 HTML 和 Markdown', async () => {
  for (const path of paths) {
    const session = createSession()
    const { snapshot } = session
    if (path !== '/') await session.execute('open("' + path + '")', snapshot.version, '测试')
    assert.equal(snapshot.page.path, path)
    assert.equal(markdown(snapshot.page, snapshot.version), snapshot.markdown)
    assert.doesNotMatch(snapshot.markdown, /<Location|<Filters|<Dialog|\u0000/)
    assert.ok(session.html.includes('name="version" value="' + snapshot.version + '"'))
    assert.match(session.html, /name="command"/)
  }
})

test('Pi 无需浏览器即可获取完整页面及同页增量', async () => {
  const session = createSession()
  const { snapshot } = session
  await session.execute('open("/customers")', snapshot.version, '测试')
  const agent = await agentFor(session, config, scripted([
    click('张三/编辑'), call('submit', { fields: { city: '杭州' }, action: 4 }), report('info', '已核对'),
  ]))
  await agent.run('修改城市并核对')
  assert.deepEqual(agent.status.rounds.map(r => r.mode), ['full', 'full', 'delta'])
  assert.match(agent.status.rounds[2].markdown, /未变行/)
})

test('Pi 发给模型的上下文只包含 Markdown 页面和工具信息，不含业务 HTML', async () => {
  const session = createSession()
  assert.match(session.html, /<form/)
  const inputs: string[] = []
  const agent = await agentFor(session, config, scripted(({ messages }) => {
    inputs.push(JSON.stringify(messages))
    return inputs.length === 1 ? call('submit', { action: 1 }) : report('info', '已读取')
  }))
  await agent.run('查看订单')
  assert.equal(inputs.length, 2)
  assert.match(inputs[0], /# 功能菜单/)
  assert.match(inputs[1], /# 订单查询/)
  for (const input of inputs) assert.doesNotMatch(input, /<form|<table|<button|gui-view|data-ref=/)
})
