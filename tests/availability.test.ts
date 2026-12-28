import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { availableControls, controlHint, controlState, defineApp, defineComponent, definePage, defineRoutes,
  executeBatch, isAvailable, optionReason, visibleControls, type Action } from '@linghao-ai/ai-gui'
import { createHuman } from '@linghao-ai/ai-gui/react'
import { AgentView } from '@linghao-ai/ai-gui/devtools'
import { createSession } from '@linghao-ai/ai-gui/server'
import { tasks } from '../examples/tasks/app'
import { createSession as shop } from '../examples/commerce/server'

test('AI 面板默认选中可操作视图，原始 MD 单独设为页签', () => {
  const markdown = '# 菜单\n/ · v1 · view=opaque\n[新增][2]\n\n[2]: action:navigate?path=%2Fnew "click"'
  const html = renderToStaticMarkup(createElement(AgentView, { snapshot: { markdown }, children: null,
    expand: null, send() {}, onHover() {}, notify() {} }))
  assert.match(html, /role="tab"[^>]*aria-selected="true"[^>]*>AI 视图/)
  assert.match(html, /role="tab"[^>]*aria-selected="false"[^>]*>原始 MD/)
  assert.match(html, /\[新增\]\(click:2\)/)
  assert.doesNotMatch(html, /view=opaque|action:navigate/)
})

const base = {
  path: '/panel', title: '设置', initialState: () => '',
  onOpen: (state: string) => ({ state, message: '打开' }),
  onBack: (state: string) => ({ state, message: '返回' }),
}
const entries = { '/': { title: '首页' }, '/panel': { title: '设置' } }

test('可见控件保留编号和不可用原因，人类、AI 和服务端使用同一状态', async () => {
  const calls: string[] = []
  const change = (state = '') => {
    calls.push(state)
    return { state, message: '已修改' }
  }
  const custom = defineComponent({
    name: 'Sync', actions: ['click'], renderAI: p => p.label,
    renderHuman: p => createElement('button', { onClick: p.click }, p.label),
  })
  const panel = definePage({
    ...base,
    render: (_, { Page, Field, Action, Button, Custom, Select, Quantity, Input }) => Page({
      title: '设置', children: [
        Action({ name: 'save', label: '保存', disabled: '请补充资料[77]\n再提交', onExecute: change }),
        Button('刷新', change, { busy: '同步中', disabled: true }),
        Field({ name: 'code', type: 'text', label: '编号', value: 'A1', readOnly: '系统生成', onChange: change }),
        Field({ name: 'speed', type: 'enum', label: '速度', options: ['标准', '加急'],
          disabledOptions: { 加急: '运力不足' }, onChange: change }),
        Select('方式', '自取', ['自取', '配送'], change, { disabledOptions: { 配送: '超出范围' } }),
        Quantity('数量', 0, 0, 2, n => change(String(n)), { disabled: true }),
        Input('账号', '用户', change, { readOnly: true }),
        Custom('Sync', { label: '同步', busy: true }, change),
      ],
    }),
  })
  const app = defineApp({ manifest: defineRoutes(entries, { components: [custom] }),
    initialState: base.initialState, pages: { '/panel': panel.describe } })
  const session = createSession(app)
  await session.execute('open("/panel")', 1, '测试')
  const { snapshot } = session
  const { markdown, page } = snapshot
  assert.deepEqual(visibleControls(page).map(controlState),
    ['disabled', 'busy', 'readOnly', 'enabled', 'enabled', 'disabled', 'readOnly', 'busy', 'enabled'])
  assert.deepEqual(availableControls(page).map(c => c.ref), [4, 5, 9])
  assert.match((await session.execute('read()', 2, '测试')).message, /3 个可用操作/)
  assert.match(markdown, /\[保存\]\(click:1\)（暂不可用 · 请补充资料/)
  assert.doesNotMatch(markdown, /\[77\]|\n再提交|编号.*可用 "" 清空/)
  assert.match(markdown, /\[刷新\]\(click:2\)（处理中 · 同步中）/)
  assert.match(markdown, /编号.*A1.*只读 · 系统生成/)
  assert.match(markdown, /可选 "标准"，.*加急 暂不可选 · 运力不足/)
  assert.match(markdown, /\[同步\]\(click:8\)（处理中）/)
  assert.equal(optionReason({ disabledOptions: {} }, 'toString'), undefined)
  const html = renderToStaticMarkup(createElement(createHuman({ components: [custom] }), { page }))
  assert.match(html, /<button[^>]*disabled=""[^>]*>保存/)
  assert.match(html, /aria-busy="true"/)
  assert.match(html, /<input[^>]*readOnly=""[^>]*value="A1"/)
  assert.match(html, /<option[^>]*disabled=""[^>]*>加急/)
  assert.match(html, /<fieldset[^>]*disabled=""[^>]*><button>同步/)
  const ai = renderToStaticMarkup(createElement(AgentView, { snapshot: { markdown }, children: null, expand: null,
    send() {}, onHover() {}, notify() {} }))
  assert.match(ai, /<button[^>]*disabled=""[^>]*>\[保存\]\(click:1\)/)
  for (const command of ['click(1)', 'click(2)', 'fill(3, "1")', 'fill(4, "加急")', 'fill(5, "配送")',
    'fill(6, "1")', 'fill(7, "")', 'click(8)']) {
    assert.equal((await session.execute(command, 2, '测试')).status, 400, command)
  }
  const blocked: Action[] = ['save', '[1]保存', '刷新', ['code', '2'], ['speed', '加急'], '同步']
  for (const action of blocked) {
    const result = await executeBatch(session, 2, [action], '测试')
    assert.equal(result.status, 400)
    assert.match(result.message, /暂不可用|处理中|只读|暂不可选/)
  }
  assert.deepEqual(calls, [])
  assert.equal(snapshot.version, 2)
  assert.equal((await executeBatch(session, 2, [['speed', '标准'], ['方式', '自取']], '测试')).status, 200)
  assert.deepEqual(calls, ['标准', '自取'])
})

test('每一步按最新状态判断，可先填写再点击，也会在清空后阻止提交', async () => {
  const session = createSession(tasks)
  await session.execute('open("/tasks")', 1, '测试')
  const { snapshot } = session
  const add = () => visibleControls(snapshot.page).find(c => c.label === '添加')!
  assert.equal(controlHint(add()), '暂不可用 · 请填写任务内容')
  const result = await executeBatch(session, snapshot.version, [[1, '新任务'], 2], '测试')
  assert.equal(result.status, 200, result.message)
  assert.match(snapshot.markdown, /新任务/)
  assert.equal(isAvailable(add()), false)
  await session.execute('fill(1, "草稿")', snapshot.version, '测试')
  assert.equal(isAvailable(add()), true)
  const blocked = await executeBatch(session, snapshot.version, [[1, '  '], 2], '测试')
  assert.equal(blocked.status, 400)
  assert.equal(blocked.receipts.length, 1)
  assert.match(blocked.message, /请填写任务内容/)
  assert.equal(add().ref, 2)
  assert.equal(isAvailable(add()), false)
})

test('禁用的菜单项不能通过编号、路径、动作跳转或批次打开', async () => {
  const manifest = defineRoutes({ ...entries, '/report': { title: '报表', disabled: '待开通' } })
  const panel = definePage({
    ...base, render: (state, { Page, Button }) => Page({ title: '设置', children: [
      Button('跳转', () => ({ state, message: '进入', navigate: { path: '/report' } })),
    ] }),
  })
  const session = createSession(defineApp({ manifest, initialState: base.initialState,
    pages: { '/panel': panel.describe, '/report': panel.describe } }))
  const { snapshot } = session
  assert.match(snapshot.markdown, /报表\]\((?:click|submit):\d+\)（暂不可用 · 待开通）/)
  for (const cmd of ['click(2)', 'open("/report")']) {
    assert.match((await session.execute(cmd, 1, '测试')).message, /待开通/)
  }
  assert.equal((await executeBatch(session, 1, ['报表'], '测试')).status, 400)
  await session.execute('click(1)', 1, '测试')
  const directory = manifest.menuMarkdown(snapshot.page, 2)
  assert.match(directory, /待开通/)
  assert.doesNotMatch(directory, /open\("\/report"\)/)
  assert.equal((await session.execute('click(1)', 2, '测试')).status, 400)
  assert.equal(snapshot.page.path, '/panel')
})

test('取消按钮处理中时 back 和直接点击都不能关闭弹窗', async () => {
  const dialog = definePage({
    ...base, render: (state, { Dialog, Button }) => Dialog({
      kind: 'form', title: '确认', description: '', fields: [],
      submit: Button('保存', () => ({ state, message: '' })),
      cancel: Button('取消', () => ({ state, message: '' }), { busy: '正在保存' }),
    }),
  })
  const app = defineApp({ manifest: defineRoutes(entries), initialState: base.initialState, pages: { '/panel': dialog.describe } })
  const session = createSession(app)
  await session.execute('click(1)', 1, '测试')
  for (const command of ['back()', 'click(2)']) {
    assert.match((await session.execute(command, 2, '测试')).message, /正在保存/)
  }
  await assert.rejects(dialog.describe('').apply({ action: 'back' }), /正在保存/)
  assert.equal(session.snapshot.version, 2)
})

test('订单草稿逐项给出缺失条件，不满足门槛的优惠券可见且无法选中', async () => {
  const session = shop()
  const { snapshot } = session
  const run = (...actions: Action[]) => executeBatch(session, snapshot.version, actions, '测试')
  await run('新增订单')
  assert.match(snapshot.markdown, /核对订单\]\((?:click|submit):\d+\)（暂不可用 · 请先选择客户）/)
  await run('选择客户')
  assert.match(snapshot.markdown, /确认选择\]\((?:click|submit):\d+\)（暂不可用 · 请选择客户）/)
  await run('张三/选择', '确认选择')
  assert.match(snapshot.markdown, /核对订单\]\((?:click|submit):\d+\)（暂不可用 · 请至少选择一种商品）/)
  await run('选择优惠券')
  assert.match(snapshot.markdown, /满600减80.*还差.*选择\]\((?:click|submit):\d+\)（暂不可用 · 未达使用门槛）/)
  const before = snapshot.version
  assert.equal((await run('满600减80/选择')).status, 400)
  assert.equal(snapshot.version, before)
  await run('取消', '选择商品', '下一页')
  assert.match(snapshot.markdown, /数量.*暂不可用 · 已售罄/)
})

test('选项全部不可选时禁用必填控件，可选枚举仍允许清空原值', async () => {
  const panel = definePage({
    ...base,
    render: (_, { Page, Field, Select }) => {
      const onChange = (state: string) => ({ state, message: '已修改' })
      const choice = { type: 'enum' as const, value: '加急', options: ['加急'], disabledOptions: { 加急: '运力不足' }, onChange }
      return Page({ title: '设置', children: [
        Field({ ...choice, label: '配送', name: 'delivery', required: true }),
        Select('方式', '加急', choice.options, onChange, { disabledOptions: choice.disabledOptions }),
        Field({ ...choice, label: '备选', name: 'backup' }),
      ] })
    },
  })
  const view = panel.describe('')
  assert.deepEqual(availableControls(view.page).map(c => c.ref), [3])
  await assert.rejects(view.apply({ action: 'fill', ref: 1, value: '加急' }), /没有可用选项/)
  await assert.rejects(view.apply({ action: 'fill', ref: 2, value: '加急' }), /没有可用选项/)
  await assert.rejects(view.apply({ action: 'fill', ref: 3, value: '加急' }), /运力不足/)
  assert.equal((await view.apply({ action: 'fill', ref: 3, value: '' })).state, '')
})
