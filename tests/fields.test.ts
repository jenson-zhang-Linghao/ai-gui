import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { controlAction, defineApp, definePage, defineRoutes, executeBatch, visibleControls,
  type FieldDefinition, type FieldValue } from '@linghao-ai/ai-gui'
import { createHuman } from '@linghao-ai/ai-gui/react'
import { createSession } from '@linghao-ai/ai-gui/server'
import { tasks } from '../examples/tasks/app'
import { PlannedDate } from '../examples/tasks/date-picker'

const entries = { '/': { title: '首页' }, '/settings': { title: '设置' } }
const base = {
  path: '/settings', title: '设置', initialState: () => '',
  onOpen: (state: string) => ({ state, message: '打开' }),
  onBack: (state: string) => ({ state, message: '返回' }),
}
function settings() {
  const writes: FieldValue[] = []
  const change = (value: FieldValue) => {
    writes.push(value)
    return { state: String(value), message: '已修改' }
  }
  const panel = definePage({
    ...base,
    render: (_, { Page, Field, Action }) => Page({ title: '设置', children: [
      Field({ name: 'deliveryDate', label: '配送日期', type: 'date', required: true,
        min: '2028-02-28', max: '2028-03-01', onChange: change }),
      Field({ name: 'count', label: '数量', type: 'integer', min: 0, max: 9, onChange: change }),
      Field({ name: 'weight', label: '重量', type: 'number', min: 0, required: true,
        validate: async value => value < 5, onChange: change }),
      Field({ name: 'active', label: '启用', type: 'boolean', value: false, onChange: change }),
      Field({ name: 'level', label: '等级', type: 'enum', options: ['普通', '优先[82]'], onChange: change }),
      Field({ name: 'note', label: '备注', type: 'text', maxLength: 3, onChange: change }),
      Action({ name: 'save', label: '保存', batchBoundary: true, onExecute: () => change('保存') }),
    ] }),
  })
  const app = defineApp({ manifest: defineRoutes(entries), initialState: base.initialState, pages: { '/settings': panel.describe } })
  return { session: createSession(app), writes }
}

test('语义字段共享服务端校验，拒绝无效日期、类型、范围、必填和异步校验失败的写入', async () => {
  const { session, writes } = settings()
  await session.execute('open("/settings")', 1, '测试')
  const { snapshot } = session
  for (const command of [
    'fill(1, "")', 'fill(1, "2028-02-27")', 'fill(1, "2028-03-02")', 'fill(1, "2028-02-30")',
    'fill(1, "2028-2-28")', 'fill(2, "1.5")', 'fill(2, "10")', 'fill(2, "-1")',
    'fill(3, "NaN")', 'fill(3, "0x02")', 'fill(3, "5.5")', 'fill(4, "0")',
    'fill(5, "其他")', 'fill(6, "超过长度")', 'fill(7, "保存")', 'click(1)',
  ]) {
    assert.equal((await session.execute(command, 2, '测试')).status, 400, command)
    assert.equal(snapshot.version, 2)
  }
  assert.deepEqual(writes, [])
  assert.match(snapshot.markdown, /配送日期.*YYYY-MM-DD.*2028-02-28.*2028-03-01.*必填/)
  assert.match(snapshot.markdown, /启用 = false/)
  assert.doesNotMatch(snapshot.markdown, /\[82\]/)
  const result = await executeBatch(session, 2, [
    ['deliveryDate', '2028-02-29'], ['数量', 0], ['weight', '1.25'], ['active', 'false'], ['启用', 'true'],
    ['等级', '优先[82]'], ['note', '备注'], ['count', ''], ['active', ''], ['note', ''], 'save', 'back',
  ], '测试')
  assert.equal(result.status, 200, result.message)
  assert.deepEqual(writes, ['2028-02-29', 0, 1.25, false, true, '优先[82]', '备注', null, null, '', '保存'])
  assert.equal(snapshot.page.path, '/settings')
})

test('人类控件、AI 文本可以分别替换，编号、约束和业务处理不受影响', async () => {
  const { session } = settings()
  await session.execute('open("/settings")', 1, '测试')
  const { page, version, markdown } = session.snapshot
  const copy = JSON.parse(JSON.stringify(page))
  assert.equal(defineRoutes(entries).markdown(copy, version), markdown)
  const changed = defineRoutes(entries, { aiFields: { date: () => '等待填写[99]' } }).markdown(copy, version)
  assert.match(changed, /\[deliveryDate:date\] 配送日期 = "" .*YYYY-MM-DD.*必填.*等待填写/)
  assert.doesNotMatch(changed, /\[99\]/)
  assert.deepEqual(visibleControls(copy).slice(0, 7).map(controlAction), ['fill','fill','fill','fill','fill','fill','click'])
  const html = renderToStaticMarkup(createElement(createHuman(), { page: copy }))
  assert.match(html, /type="date".*min="2028-02-28".*max="2028-03-01"/)
  const Human = createHuman({
    fields: { date: ({ field, clear }) => {
      assert.equal(clear, undefined)
      return createElement('input', { type: 'text', placeholder: field.name })
    } },
    actions: { save: () => createElement('button', {}, '保存设置') },
  })
  const custom = renderToStaticMarkup(createElement(Human, { page: copy }))
  assert.match(custom, /placeholder="deliveryDate"/)
  assert.match(custom, /保存设置/)
  assert.doesNotMatch(custom, /type="date"/)
  assert.equal(defineRoutes(entries).markdown(copy, version), markdown)
})

test('日期选择与清空共用一个业务字段，AI 直接填值，快照不携带渲染器或日历步骤', async () => {
  const session = createSession(tasks)
  const { snapshot } = session
  await executeBatch(session, 1, ['任务安排', ['#1/plannedDate', '2028-02-29']], '测试')
  const controls = visibleControls(snapshot.page)
  assert.equal(controls[0].field?.type, 'date')
  assert.equal(controls[0].field?.name, 'plannedDate')
  assert.equal(controls[1].operation, 'complete')
  assert.doesNotMatch(JSON.stringify(snapshot.page), /DatePicker|PlannedDate|renderHuman|renderAI/)
  assert.match(snapshot.markdown, /\[plannedDate\.1:date\] 计划日期 = 2028-02-29.*YYYY-MM-DD/)
  assert.doesNotMatch(snapshot.markdown, /清空计划日期|选择月份/)
  const Human = createHuman({ fields: { date: PlannedDate } })
  const html = renderToStaticMarkup(createElement(Human, { page: snapshot.page }))
  assert.match(html, /清空计划日期/)
  assert.equal(html.match(/data-ref=/g)?.length, 4)
  const v = snapshot.version
  assert.equal((await session.execute('fill(1, "")', v, '测试')).status, 200)
  assert.match(snapshot.markdown, /\[plannedDate\.1:date\] 计划日期 = "".*未安排/)
  assert.equal((await session.execute('fill(1, "2028-02-29")', v, '测试')).status, 409)
  assert.equal((await executeBatch(session, snapshot.version, ['#2/complete'], '测试')).status, 200)
  assert.doesNotMatch(snapshot.markdown, /核对下周日程/)
})

test('字段身份包括语义类型，旧编号不能跨类型写入，即便字段名与标签不变', async () => {
  const panel = definePage({
    ...base,
    render: (state, { Page, Field }) => Page({ title: '设置', children: [
      Field({ name: 'value', label: '值', type: state ? 'text' : 'date', onChange: (value: string) => ({ state: value, message: '切换' }) }),
    ] }),
  })
  const session = createSession(defineApp({ manifest: defineRoutes(entries), initialState: base.initialState, pages: { '/settings': panel.describe } }))
  await session.execute('open("/settings")', 1, '测试')
  const result = await executeBatch(session, 2, [[1, '2028-01-01'], [1, '旧操作']], '测试')
  assert.equal(result.status, 400)
  assert.equal(result.receipts.length, 1)
})

test('非法字段配置在页面构建时失败', () => {
  const common = { name: 'value', label: '值', onChange: () => ({ state: '', message: '' }) }
  const invalid: FieldDefinition<string>[] = [
    { ...common, type: 'number', min: 10, max: 1 }, { ...common, type: 'date', min: '2027-02-29' },
    { ...common, type: 'enum', options: ['a', 'a'] }, { ...common, type: 'text', maxLength: 41 },
  ]
  for (const field of invalid) {
    const page = definePage({ ...base, render: (_, { Page, Field }) => Page({ title: '配置', children: [Field(field)] }) })
    assert.throws(() => page.describe(''), /无效|长度/)
  }
})
