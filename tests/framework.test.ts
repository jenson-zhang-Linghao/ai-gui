import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSession } from 'ai-gui/server'
import { defineApp, definePage, defineRoutes, executeBatch, visibleControls } from 'ai-gui'
import { browserRenderer } from 'ai-gui/react'
import { tasks } from '../examples/tasks/app'
import { commerce } from '../examples/commerce/app'

test('应用独立注册路由和模板，同一进程中的会话不共享状态', async () => {
  const a = createSession(tasks)
  const b = createSession(tasks)
  const shop = createSession(commerce)
  assert.match(a.snapshot.markdown, /任务中心/)
  assert.doesNotMatch(a.snapshot.markdown, /订单查询|客户管理/)
  assert.doesNotMatch(shop.snapshot.markdown, /待办事项/)
  assert.equal(a.snapshot.agent, undefined)
  assert.equal((await a.execute('open("/orders")', 1, '测试')).status, 400)
  assert.equal((await shop.execute('open("/tasks")', 1, '测试')).status, 400)
  const initial = a.snapshot.version
  const batch = await executeBatch(a, initial, ['待办事项', '整理会议记录/完成', '已完成'], '测试')
  assert.equal(batch.status, 200, batch.message)
  assert.match(a.snapshot.markdown, /整理会议记录 #1/)
  const directory = tasks.manifest.menuMarkdown(a.snapshot.page, a.snapshot.version)
  assert.match(directory, /open\("\/tasks"\)/)
  assert.match(directory, /返回任务中心/)
  assert.equal((await a.execute('back()', initial, '测试')).status, 409)
  assert.equal((await a.execute('back()', a.snapshot.version, '测试')).status, 200)
  assert.doesNotMatch(a.snapshot.markdown, /整理会议记录/)
  assert.equal(b.snapshot.version, 1)
  assert.equal(shop.snapshot.version, 1)
  await b.execute('open("/tasks")', 1, '测试')
  assert.match(b.snapshot.markdown, /整理会议记录/)
  a.reset()
  assert.equal(a.snapshot.page.path, '/')
  assert.equal(b.snapshot.page.path, '/tasks')
})

test('默认模板和应用模板都能在客户端复现，显式提交边界不依赖按钮文案', async () => {
  const session = createSession(tasks)
  const { snapshot } = session
  const local = browserRenderer(new EventTarget() as EventSource, assert.fail, tasks.manifest.markdown)
  for (const path of ['/', '/done', '/tasks']) {
    await session.execute('open("' + path + '")', snapshot.version, '测试')
    const { markdown, ...data } = snapshot
    assert.equal(local.render(structuredClone(data)).markdown, markdown)
    assert.equal(snapshot.page.path, path)
    assert.equal(visibleControls(snapshot.page).length, markdown.match(/\[\d+\]/g)?.length)
  }
  assert.match(snapshot.markdown, /添加任务/)
  const result = await executeBatch(session, snapshot.version, [['任务内容', '验收清单'], '添加', '已完成'], '测试')
  assert.equal(result.status, 200)
  assert.equal(result.receipts.length, 2)
  assert.equal(snapshot.page.path, '/tasks')
  assert.match(snapshot.markdown, /验收清单 #4/)
  assert.equal((await executeBatch(session, snapshot.version, ['#4/完成', '已完成'], '测试')).status, 200)
  assert.match(snapshot.markdown, /验收清单 #4/)
})

test('仅用框架 API 可运行自定义页面，菜单、历史和异步动作可独立工作', async () => {
  const manifest = defineRoutes({
    '/': { title: '设备' },
    '/lights': { title: '灯光', aliases: ['照明'] },
  })
  const light = definePage({
    path: '/lights', title: '灯光', initialState: () => false,
    onOpen: state => ({ state, message: '打开' }),
    onBack: state => ({ state, message: '返回' }),
    render: (state, { Table, Button }) => Table({
      title: '灯光', page: 1, pageSize: 1, toolbar: [], data: [{ id: 1 }],
      onPage: () => ({ state, message: '翻页' }),
      columns: [{ label: '当前状态', cell: () => state ? '亮' : '暗' }],
      actions: () => [Button('保存', async () => ({ state: !state, message: '已切换' }))],
    }),
  })
  const app = defineApp({ manifest, initialState: light.initialState, pages: { '/lights': light.describe } })
  const session = createSession(app)
  const result = await executeBatch(session, 1, ['照明', '保存', 'back', '灯光'], '测试')
  assert.equal(result.receipts.length, 4)
  assert.match(session.snapshot.markdown, /亮/)
  assert.equal(session.snapshot.version, 5)
  assert.throws(() => defineRoutes({ '/': { title: '首页' }, '/x': { title: '首页' } }), /重复/)
  assert.throws(() => defineRoutes({ '/': { title: '首页' }, 'x': { title: '灯' } }), /无效页面路径/)
  assert.throws(() => defineRoutes({ '/': { title: '首页' }, '/events': { title: '事件' } }), /接口冲突/)
})
