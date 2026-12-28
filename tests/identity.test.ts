import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defineApp, definePage, defineRoutes, executeBatch } from '@linghao-ai/ai-gui'
import { client } from './http'
import { createSession, createMiddleware } from '@linghao-ai/ai-gui/server'
import { createPageActions } from '@linghao-ai/ai-gui/react'
import { tasks } from '../examples/tasks/app'

test('按 #ID 操作只认行 ID，标题里的编号不能冒充其他对象', async () => {
  const session = createSession(tasks)
  const { snapshot } = session
  await executeBatch(session, 1, ['待办事项'], '测试')
  await executeBatch(session, snapshot.version, [['任务内容', '#3'], '添加'], '测试')
  const version = snapshot.version
  const result = await executeBatch(session, version, ['#3/完成'], '测试')
  assert.equal(result.status, 400)
  assert.equal(snapshot.version, version)
  assert.match(snapshot.markdown, /#3 #4/)
  const ok = await executeBatch(session, version, ['#4/完成'], '测试')
  assert.equal(ok.message, '已完成任务 #4')
})

function dynamicForm() {
  const manifest = defineRoutes({ '/': { title: '首页' }, '/edit': { title: '编辑' } })
  const hits: string[] = []
  const form = definePage({
    path: '/edit', title: '编辑', initialState: () => '',
    onOpen: state => ({ state, message: '打开' }), onBack: state => ({ state, message: '返回' }),
    render(state, { Input, Button, Dialog }) {
      function record(message: string) {
        hits.push(message)
        return { state, message }
      }
      return Dialog({
        kind: 'form', title: '编辑', description: '',
        fields: [
          Input('类型', state, value => ({ state: value, message: '已更新' })),
          ...(state === '展开' ? [Input('额外信息', '', () => record('新增项'))] : []),
        ],
        submit: Button('提交', () => record('提交'), { id: state === '切换' ? 'publish' : 'save' }),
        cancel: Button('取消', () => record('取消')),
      })
    },
  })
  const app = defineApp({ manifest, initialState: form.initialState, pages: { '/edit': form.describe } })
  return { app, session: createSession(app), hits }
}

test('排队的取消按钮不能在表单扩展后变成提交，连续输入仍可执行', async t => {
  const { app, hits } = dynamicForm()
  const request = client(createMiddleware(app))
  await request('/ai/ui-action', { command: 'open("/edit")', version: 1 })
  const original = { version: 2 }
  const requests: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    const data = JSON.parse(String(options.body))
    requests.push(data.command)
    return request(url, data)
  })
  const queue = createPageActions()
  const send = (command: string) => queue.send(command, original, '人类')
  const results = await Promise.allSettled([send('fill(1, "展")'), send('fill(1, "展开")'), send('click(3)')])
  assert.deepEqual(hits, [])
  assert.deepEqual(results.map(r => r.status), ['fulfilled', 'fulfilled', 'rejected'])
  assert.equal(requests.length, 2)
  await queue.send('click(4)', { version: 4 }, '人类')
  assert.deepEqual(hits, ['取消'])
})

test('批次中同名同位置的按钮更换业务 ID 后须重新读取，原动作可继续执行', async () => {
  const { session, hits } = dynamicForm()
  await session.execute('open("/edit")', 1, '测试')
  const before = session.snapshot.version
  const stale = await executeBatch(session, before, [[1, '切换'], '[2]提交'], '测试')
  assert.equal(stale.status, 400)
  assert.equal(stale.receipts.length, 1)
  assert.deepEqual(hits, [])
  const fresh = await executeBatch(session, session.snapshot.version, [[1, '切换'], 2], '测试')
  assert.equal(fresh.status, 200)
  assert.deepEqual(hits, ['提交'])
})

test('数量选择器的行 ID 不从标题和别名推断，显式 ID 才能满足行限制', async () => {
  const manifest = defineRoutes({ '/': { title: '首页' }, '/stock': { title: '库存' } })
  const stock = definePage({
    path: '/stock', title: '库存', initialState: () => 0,
    onOpen: state => ({ state, message: '打开' }), onBack: state => ({ state, message: '返回' }),
    render: (state, { Quantity, Button, Dialog }) => Dialog({
      kind: 'form', title: '库存', description: '', fields: [],
      rows: [{
        rowId: 4, title: '#3', aliases: ['#2', '货品', '#3/数量'],
        controls: [Quantity('数量', state, 0, 9, value => ({ state: value, message: '已修改' }))],
      }],
      submit: Button('保存', () => ({ state, message: '已保存' })),
      cancel: Button('取消', () => ({ state, message: '已取消' })),
    }),
  })
  const session = createSession(defineApp({
    manifest, initialState: stock.initialState, pages: { '/stock': stock.describe },
    decorate(page) {
      if (page.kind === 'form') page.rows![0].controls![0].requiresRowId = true
    },
  }))
  await session.execute('open("/stock")', 1, '测试')
  const version = session.snapshot.version
  for (const selector of ['#3', '#2', '#2/数量', '#3/数量', '货品', '4/数量', 1]) {
    assert.equal((await executeBatch(session, version, [[selector, 5]], '测试')).status, 400)
    assert.equal(session.snapshot.version, version)
  }
  assert.equal((await executeBatch(session, version, [['#4', 5]], '测试')).status, 200)
  assert.match(session.snapshot.markdown, /数量 = 5/)
})

test('整表填写导致提交按钮移位或更换业务 ID 时，整次操作回滚', async () => {
  const { session, hits } = dynamicForm()
  await session.execute('open("/edit")', 1, '测试')
  for (const value of ['展开', '切换']) {
    const result = await session.execute({ fields: { 类型: value }, action: 2 }, 2, '测试')
    assert.equal(result.status, 400)
    assert.match(result.message, /控件已变化/)
  }
  assert.deepEqual(hits, [])
  assert.equal(session.snapshot.version, 2)
  assert.match(session.snapshot.markdown, /类型 = ""/)
})
