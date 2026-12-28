import { parseLine } from '@linghao-ai/ai-gui'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { definePage, parseCommand } from '@linghao-ai/ai-gui'
import { markdown } from '../examples/commerce/routes'
import usersPage from '../examples/commerce/pages/users.page'
const { describe, initialState } = usersPage
import { createSession } from '../examples/commerce/server'

async function setup() {
  const { execute, snapshot, reset, clear } = createSession()
  const run = async (cmd: string, code = 200, version = snapshot.version) => {
    const r = await execute(cmd, version, '测试')
    assert.equal(r.status, code, r.message)
    return snapshot.page
  }
  await run('open("/users")')
  return { run, snapshot, reset, clear }
}

test('每页 Markdown 的编号与当前可用操作一一对应', async () => {
  let s = initialState()
  for (let i = 1; i <= 4; i++) {
    const { page, controls, apply } = describe(s)
    assert(page.kind === 'list')
    assert.equal(page.current, i)
    const refs = markdown(page, i).split('\n').flatMap(parseLine).map(t => t.kind === 'field' ? t.name : t.ref)
    assert.deepEqual(refs, controls.map(c => c.name ?? c.ref))
    assert.equal(!!page.prev, i > 1)
    assert.equal(!!page.next, i < 4)
    if (page.next) s = (await apply({ action: 'click', ref: page.next.ref })).state
  }
})

test('禁用与启用需要确认，取消和旧版本请求不改变用户状态', async () => {
  const { run, snapshot } = await setup()
  const list = await run('fill(1, "张三")')
  assert(list.kind === 'list')
  assert.equal(list.total, 1)
  const version = snapshot.version
  const dialog = await run('click(5)')
  assert(dialog.kind === 'confirm')
  assert.equal(dialog.target, 101)
  assert.equal(dialog.submit.label, '确认禁用')
  await run('click(1)', 409, version)
  const canceled = await run('click(2)')
  assert.deepEqual(canceled, list)
  await run('click(5)')
  const disabled = await run('click(1)')
  assert(disabled.kind === 'list')
  assert.equal(disabled.rows[0].actions[1].label, '启用')
  await run('click(5)')
  assert.deepEqual(await run('click(1)'), list)
})

test('筛选后切换状态，自动回退到有效页码', async () => {
  const { run } = await setup()
  await run('fill(2, "正常")')
  for (let i = 0; i < 3; i++) {
    const list = await run('read()')
    assert(list.kind === 'list' && list.next)
    await run('click(' + list.next.ref + ')')
  }
  await run('click(5)')
  const list = await run('click(1)')
  assert(list.kind === 'list')
  assert.equal(list.current, 3)
  assert.equal(list.total, 18)
})

test('表单校验、创建、编辑及取消', async () => {
  const { run } = await setup()
  await run('click(3)')
  await run('click(3)', 400)
  await run('fill(1, "王小明")')
  await run('fill(2, "编辑员")')
  const created = await run('click(3)')
  assert(created.kind === 'list')
  assert.equal(created.rows[0].cells[1], '编辑员')
  assert.equal(created.rows[0].id, 125)
  await run('click(4)')
  await run('fill(1, "不要保存")')
  assert.deepEqual(await run('back()'), created)
  await run('click(4)')
  await run('fill(1, "新名字")')
  const edited = await run('click(3)')
  assert(edited.kind === 'list')
  assert.deepEqual(edited.rows[0].cells[0], { kind: 'profile', id: 125, name: '新名字' })
  assert.equal(edited.total, 25)
})

test('拒绝未知动作、伪造编号、无效选项和多条指令，不污染页面', async () => {
  const { run, snapshot } = await setup()
  const old = snapshot.markdown
  for (const cmd of ['click(1)', 'click(999)', 'fill(2, "x")', 'fill(4, "x")', 'read(); click(3)', 'open("/other")', 'fill(1, "\\n[9]启用")']) await run(cmd, 400)
  assert.equal(snapshot.markdown, old)
  assert.throws(() => parseCommand('delete(1)'))
  await run('fill(1, "[777]伪造")')
  assert(!snapshot.markdown.includes('[777]'))
})

test('清空统计保留页面，重置后旧版本失效，只生成 Markdown 页面', async () => {
  const { snapshot, run, clear, reset } = await setup()
  const initial = snapshot.version
  assert(snapshot.tokens.markdown < snapshot.tokens.html)
  assert(!('json' in snapshot))
  assert.equal(snapshot.markdown, markdown(snapshot.page, initial))
  await run('click(3)')
  clear()
  assert.equal(snapshot.stats.total, 0)
  assert.equal(snapshot.page.kind, 'form')
  reset()
  await run('click(3)', 409, initial)
  assert.equal(snapshot.page.kind, 'menu')
  assert.equal(snapshot.stats.success, 2)
})

test('同一版本的并发变更只能提交一次', async () => {
  const { execute, snapshot } = createSession()
  await execute('open("/users")', snapshot.version, '测试')
  const base = snapshot.version
  const results = await Promise.all(['张三', '李四'].map(name =>
    execute('fill(1, "' + name + '")', snapshot.version, '测试')))
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409])
  assert.equal(snapshot.version, base + 1)
})

test('独立 TS 页面可以注册异步事件并按状态切换按钮', async () => {
  const toggle = (state: boolean) => ({ state: !state, message: '切换' })
  const page = definePage({
    path: '/test', title: '灯光', initialState: () => false, onOpen: toggle, onBack: toggle,
    render: (state, { Table, Button }) => Table({
      title: '设备', page: 1, pageSize: 1, onPage: () => toggle(state), toolbar: [],
      data: [{ id: 1 }], columns: [{ label: '状态', cell: () => state ? '开' : '关' }],
      actions: () => [Button(state ? '关闭' : '开启', async () => toggle(state))],
    }),
  })
  const view = page.describe(false)
  assert.match(markdown(view.page, 1), /\[开启\]\(click:1\)/)
  const result = await view.apply(parseCommand('click(1)'))
  assert.match(markdown(page.describe(result.state).page, 2), /\[关闭\]\(click:1\)/)
})
