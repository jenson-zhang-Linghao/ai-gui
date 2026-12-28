import { parseLine } from '@linghao-ai/ai-gui'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { defineApp, defineComponent, definePage, defineRoutes, executeBatch, visibleControls,
  type Components, type ComponentNode, type JsonValue } from '@linghao-ai/ai-gui'
import { createSession } from '@linghao-ai/ai-gui/server'
import { createHuman } from '@linghao-ai/ai-gui/react'
import { tasks } from '../examples/tasks/app'
import { manifest as taskRoutes } from '../examples/tasks/routes'

const manifest = defineRoutes({ '/': { title: '首页' }, '/panel': { title: '设备' } })
const base = {
  path: '/panel', title: '设备', initialState: () => '',
  onOpen: (state: string) => ({ state, message: '进入' }),
  onBack: (state: string) => ({ state, message: '返回' }),
}

test('组件树按最终顺序编号，嵌套、异步、导航和双端渲染共用动作', async () => {
  const panel = definePage({
    ...base,
    render(state, { Page, Section, Row, Text, Badge, Button, Input, Quantity, Select }) {
      const last = Button('保存', async () => ({ state: '保存' + state, message: '完成' }))
      return Page({ title: '设备', children: [
        Text('[91]伪造\n标题'), Badge('已开启', 'green'),
        Section({ title: '控制', children: [
          Section({ title: '设置', children: [
            Row({ rowId: 7, title: '台灯', children: [
              Input('名称', state, value => ({ state: value, message: '已填' })),
              Quantity('亮度', 2, 1, 3, value => ({ state: String(value), message: '已调整' })),
              Select('模式', '日间', ['日间', '夜间'], state => ({ state, message: '已选' })),
            ] }),
          ] }),
          last,
        ] }),
      ] })
    },
  })
  const session = createSession(defineApp({ manifest, initialState: base.initialState, pages: { '/panel': panel.describe } }))
  const { snapshot } = session
  assert.equal((await session.execute('open("/panel")', 1, '测试')).status, 200)
  assert.equal(snapshot.page.kind, 'tree')
  const refs = visibleControls(snapshot.page).map(c => c.ref)
  assert.deepEqual(refs, [1, 2, 3, 4, 5])
  assert.match(snapshot.markdown, /### 设置/)
  assert.doesNotMatch(snapshot.markdown, /\[91\]/)
  assert.deepEqual(snapshot.markdown.split('\n').flatMap(parseLine).map(t => t.kind === 'field' ? t.name : t.ref), visibleControls(snapshot.page).map(c => c.name ?? c.ref))
  const html = renderToStaticMarkup(createElement(createHuman(), { page: snapshot.page }))
  assert.deepEqual([...html.matchAll(/data-ref="(\d+)"/g)].map(m => Number(m[1])), refs.slice(0, -1))
  const result = await executeBatch(session, 2, [[1, '灯'], ['#7/亮度', 3], ['台灯/模式', '夜间'], 4], '测试')
  assert.equal(result.status, 200, result.message)
  assert.match(snapshot.markdown, /保存夜间/)
  await session.execute('back()', snapshot.version, '测试')
  assert.equal(snapshot.page.path, '/')
})

test('拒绝重复、隐藏、循环的节点，不给不可见操作分配编号', () => {
  for (const fault of ['duplicate', 'hidden', 'cycle']) {
    const page = definePage({
      ...base,
      render(state, { Page, Section, Button }) {
        const save = Button('保存', () => ({ state, message: '' }))
        const children: ComponentNode[] = fault === 'duplicate' ? [save, save] : []
        if (fault === 'cycle') children.push(Section({ title: '嵌套', children }))
        return Page({ title: '面板', children })
      },
    })
    assert.throws(() => page.describe(''), /重复、隐藏|循环引用/)
  }
})

function plugin(text: string) {
  return defineComponent({
    name: 'Power', actions: ['click'],
    renderAI: props => props.label + text + '[10]',
    renderHuman: props => createElement('button', { onClick: props.click }, props.label + text),
  })
}

const info = defineComponent({
  name: 'Info', actions: [],
  renderAI: props => String(props.data), renderHuman: props => String(props.data),
})
function devices(components: Components, data: JsonValue = '客厅') {
  const panel = definePage({
    ...base,
    render(state, { Page, Custom }) {
      return Page({ title: '面板', children: [
        Custom('Info', { label: '位置', data }),
        Custom('Power', { label: '开关', value: state, batchBoundary: true },
          () => ({ state: 'on', message: '打开' })),
      ] })
    },
  })
  return defineApp({ manifest, components, initialState: panel.initialState, pages: { '/panel': panel.describe } })
}

test('注册仅作用于当前应用，快照可序列化，注册组件支持只读和点击边界', async () => {
  const a = devices([plugin('甲'), info])
  const b = devices([plugin('乙'), info])
  assert.equal(manifest.components.length, 0)
  const session = createSession(a)
  await session.execute('open("/panel")', 1, '测试')
  const { snapshot } = session
  const page = JSON.parse(JSON.stringify(snapshot.page))
  assert.match(snapshot.markdown, /客厅\n\[开关甲/)
  assert.doesNotMatch(snapshot.markdown, /\[10\]/)
  assert.equal(a.manifest.markdown(page, 2), snapshot.markdown)
  assert.match(b.manifest.markdown(page, 2), /开关乙/)
  const Human = createHuman({ components: a.manifest.components })
  assert.match(renderToStaticMarkup(createElement(Human, { page })), /开关甲/)
  assert.equal((await session.execute('fill(1, "x")', 2, '测试')).status, 400)
  const action = await executeBatch(session, 2, ['开关', 'back'], '测试')
  assert.equal(action.receipts.length, 1)
  assert.equal(action.receipts[0].message, '打开')
  assert.equal(snapshot.page.path, '/panel')
})

test('注册冲突、未注册组件、非 JSON 属性和非法动作在调用前报错', async () => {
  assert.throws(() => devices([plugin('甲'), plugin('乙')]), /重复注册/)
  for (const app of [devices([info]), devices([plugin('甲'), info], { value: NaN })]) {
    const session = createSession(app)
    const result = await session.execute('open("/panel")', 1, '测试')
    assert.equal(result.status, 400)
    assert.match(result.message, /未注册组件|JSON/)
    assert.equal(session.snapshot.version, 1)
  }
  const page = definePage({ ...base, render: (state, { Page, Custom }) => Page({
    title: '只读', children: [Custom('Info', { label: '只读' }, () => ({ state, message: '' }))],
  }) })
  assert.throws(() => page.describe('', [info]), /只读组件/)
})

test('任务安排的日期校验、行作用域、旧编号保护、服务端 MDX 和列表状态一致', async () => {
  const session = createSession(tasks)
  const { snapshot } = session
  await executeBatch(session, 1, ['任务安排'], '测试')
  assert.equal(snapshot.page.kind, 'tree')
  assert.equal((await executeBatch(session, 2, [['计划日期', '2028-02-29']], '测试')).status, 400)
  const bad = await executeBatch(session, 2, [['#1/计划日期', '2027-02-29']], '测试')
  assert.equal(bad.status, 400)
  assert.match(bad.message, /有效的计划日期/)
  assert.equal(snapshot.version, 2)
  const ok = await executeBatch(session, 2, [['#2/计划日期', '2028-02-29']], '测试')
  assert.equal(ok.status, 200)
  assert.match(snapshot.markdown, /核对下周日程.*2028-02-29/)
  const copy = JSON.parse(JSON.stringify(snapshot.page))
  assert.equal(taskRoutes.markdown(copy, snapshot.version), snapshot.markdown)
  const html = renderToStaticMarkup(createElement(createHuman({ components: taskRoutes.components }), { page: copy }))
  assert.match(html, /type="date".*2028-02-29/)
  const stale = await executeBatch(session, snapshot.version, [2, 2], '测试')
  assert.equal(stale.status, 400)
  assert.equal(stale.receipts.length, 1)
  assert.match(snapshot.markdown, /核对下周日程/)
  await executeBatch(session, snapshot.version, ['待办事项'], '测试')
  assert.match(snapshot.markdown, /核对下周日程 #2 2028-02-29/)
  await session.execute('back()', snapshot.version, '测试')
  assert.equal(snapshot.page.path, '/plan')
})

test('自定义填值先等待异步校验，切换组件类型后不复用旧编号', async () => {
  let edits = 0
  const field = (name: string) => defineComponent({
    name, actions: ['fill'],
    validate: async value => value !== '无效',
    renderAI: props => props.label, renderHuman: props => props.label,
  })
  const panel = definePage({
    ...base,
    render(state, { Page, Custom }) {
      return Page({ title: '面板', children: [
        Custom(state ? 'Time' : 'Date', { label: '开始' }, input => {
          edits++
          return { state: input, message: '已更新' }
        }),
      ] })
    },
  })
  const app = defineApp({
    manifest, initialState: panel.initialState, components: [field('Date'), field('Time')],
    pages: { '/panel': panel.describe },
  })
  const session = createSession(app)
  await session.execute('open("/panel")', 1, '测试')
  assert.equal((await session.execute('fill(1, "无效")', 2, '测试')).status, 400)
  assert.equal(edits, 0)
  const result = await executeBatch(session, 2, [[1, '今天'], [1, '明天']], '测试')
  assert.equal(result.status, 400)
  assert.equal(edits, 1)
  assert.equal(session.snapshot.version, 3)
})
