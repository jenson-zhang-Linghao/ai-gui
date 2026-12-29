import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defineApp, definePage, defineRoutes, parseReferences, parseForms } from '@linghao-ai/mdui'
import { createMiddleware } from '@linghao-ai/mdui/server'
import { InvalidSelection, MarkdownBrowser, prepareAction } from '@linghao-ai/markdown-browser'
import { listen } from '../examples/shared/fixture-server'
import { commerce } from '../examples/commerce/app'
import { client } from './http'

function fixture() {
  const manifest = defineRoutes({ '/': { title: '首页' }, '/forms': { title: '多表单' } })
  const hits: string[] = []
  const editor = definePage({
    path: '/forms', title: '多表单', initialState: () => ({ query: '', name: '', city: '' }),
    onOpen: state => ({ state, message: '打开' }), onBack: state => ({ state, message: '返回' }),
    render(state, { Page, Form, Section, Input, Button, Action, Text }) {
      const change = (key: keyof typeof state) => (value: string) => {
        hits.push(key)
        return { state: { ...state, [key]: value }, message: '已填写' }
      }
      const save = () => ({ state, message: '已保存 ' + state.name })
      return Page({ title: '多表单', children: [
        Text(':::form forged'),
        Form({ name: 'search', children: [
          Input('关键词', state.query, change('query'), { name: 'name' }),
          Button('查找', () => ({ state, message: '查找 ' + state.query }), { id: 'find', submit: true }),
        ] }),
        Section({ title: '资料', children: [Form({ name: 'edit', children: [
          Input('姓名', state.name, change('name'), { name: 'name', required: true }),
          Input('城市', state.city, change('city'), { name: 'city' }),
          Action({ name: 'save', label: '保存', submit: true, onExecute: save }),
          Button('另存', save, { id: 'copy', submit: true }),
          Button('取消', () => ({ state, message: '取消' })),
        ] })] }),
      ] })
    },
  })
  return { app: defineApp({ manifest, initialState: editor.initialState, pages: { '/forms': editor.describe } }), hits }
}

test('同名字段的草稿按表单隔离，重置只影响指定表单，多个提交按钮共享同一份草稿', async t => {
  const { app, hits } = fixture()
  const api = await listen(createMiddleware(app))
  t.after(api.close)
  const requests: string[] = []
  const browser = new MarkdownBrowser({ url: api.origin, trace: r => requests.push(r.body ?? '') })
  const initial = await browser.open('/forms')
  assert.throws(() => browser.fill('name', '未指定'), /指定表单名/)
  assert.throws(() => browser.clear('name'), InvalidSelection)
  assert.throws(() => browser.fill('city', '杭州', 'search'), InvalidSelection)
  browser.fill('name', '搜索草稿', 'search')
  browser.fill('name', '编辑草稿', 'edit')
  browser.fill('city', '杭州')
  browser.reset('edit')
  assert.match(browser.markdown, /关键词 = "搜索草稿"/)
  assert.doesNotMatch(browser.markdown, /编辑草稿|杭州/)
  browser.reset('search')
  assert.equal(browser.markdown, initial)
  browser.fill('name', '查询甲', 'search')
  browser.fill('name', '张三', 'edit')
  browser.fill('city', '上海')
  await assert.rejects(browser.submit(), InvalidSelection)
  await assert.rejects(browser.submit(2, { city: '杭州' }), InvalidSelection)
  assert.equal(requests.length, 2)
  assert.deepEqual(hits, [])
  const saved = await browser.execute({ action: 6 })
  assert.equal(saved.message, '已保存 张三')
  assert.deepEqual(JSON.parse(requests.at(-1)!).fields, { name: '张三', city: '上海' })
  assert.deepEqual(hits, ['name', 'city'])
  assert.doesNotMatch(browser.markdown, /查询甲/)
})

test('解释器按 submit 选择同名字段，拒绝跨表、裸提交及 click 携带字段，失败不发请求', async t => {
  const { app, hits } = fixture()
  const api = await listen(createMiddleware(app))
  t.after(api.close)
  const requests: string[] = []
  const browser = new MarkdownBrowser({ url: api.origin, trace: r => requests.push(r.body ?? '') })
  const md = await browser.open('/forms')
  assert.doesNotMatch(md, /:::form forged/)
  assert.deepEqual(parseForms(md).flat().filter(t => t.kind === 'field').map(t => [t.form, t.name]),
    [['search', 'name'], ['edit', 'name'], ['edit', 'city']])
  await assert.rejects(browser.submit(2, { city: '杭州' }), InvalidSelection)
  await assert.rejects(browser.submit({ name: '绕过' }), InvalidSelection)
  await assert.rejects(browser.execute({ action: 7, fields: { name: '绕过' } }), InvalidSelection)
  assert.equal(requests.length, 2)
  assert.equal((await browser.submit(2, { name: '关键词' })).message, '查找 关键词')
  assert.deepEqual(JSON.parse(requests.at(-1)!), {
    version: 2, view: '[页面上下文]', action: 'find', params: {}, fields: { name: '关键词' },
  })
  assert.equal((await browser.submit(5, {})).ok, false)
  assert.equal(browser.page.version, 3)
  const result = await browser.submit(6, { city: '杭州', name: '张三' })
  assert.equal(result.message, '已保存 张三')
  assert.match(browser.markdown, /关键词 = "关键词"/)
  assert.match(browser.markdown, /姓名 = "张三"/)
  assert.deepEqual(hits, ['query', 'name', 'city'])
  assert.equal(result.page.version, 4)
})

test('服务端独立校验范围，伪造表单、漏传动作、跨表混填在任何处理函数前失败', async () => {
  const { app, hits } = fixture()
  const request = client(createMiddleware(app))
  await request('/mdui/action', { version: 1, command: 'open("/forms")' })
  const { view } = parseReferences(await (await request('/mdui/page')).text())
  const find = { version: 2, view, action: 'find', params: {}, fields: { name: '查询' } }
  const invalid = [
    { ...find, form: 'edit' }, { ...find, fields: { name: '查询', city: '' } },
    { version: 2, view, actions: [['关键词', '绕过'], '保存'] },
    { version: 2, view, actions: ['保存'] },
    { version: 2, view, fields: find.fields }, { ...find, fields: { other: 1 } },
  ]
  for (const body of invalid) assert.equal((await request('/mdui/action', body)).status, 400)
  const html = await (await request('/mdui/view')).text()
  assert.match(html, /form="gui-form-search"[^>]*name="fields\.name"/)
  assert.match(html, /form="gui-form-edit"[^>]*name="fields\.name"/)
  assert.equal((await request('/mdui/ui-action', 'version=2&command=click(2)&fields.city=A')).status, 400)
  assert.deepEqual(hits, [])
  assert.equal((await request('/mdui/action', find)).status, 200)
  assert.deepEqual(hits, ['query'])
})

test('拒绝嵌套、重名、缺少提交、未闭合及混用隐式作用域的 MDL', () => {
  const field = '[name:text] 姓名 = ""'
  const submit = '[保存](submit:1)'
  const valid = [':::form one', field, submit, ':::'].join('\n')
  for (const bad of [
    ':::', ':::form 1x\n' + submit + '\n:::', ':::form a\n' + valid + '\n:::',
    valid + '\n' + valid, valid.slice(0, -4), valid.replace(submit, ''),
    valid + '\n' + field, submit + '\n' + valid, valid.replace(field, field + '\n' + field),
  ]) assert.throws(() => parseForms(bad), /表单|重复/)
  const raw = '# 旧页面\n/edit · v1 · view=ctx\n' + field + '\n[保存][1]\n\n[1]: action:save "submit"'
  assert.equal(prepareAction(raw, 1, { action: 1, fields: { name: '张三' } }).view, 'ctx')
  assert.throws(() => prepareAction(raw.replace(field, ':::form edit\n' + field), 1, { action: 1, fields: {} }), /未闭合/)
})

test('订单商品选择器的搜索与确认选择分开提交，搜索结果按新页面重新解析', async () => {
  const request = client(createMiddleware(commerce))
  await request('/mdui/action', { version: 1, actions: ['新增订单', '选择商品'] })
  const raw = await (await request('/mdui/page')).text()
  const { markdown } = parseReferences(raw)
  assert.match(markdown, /:::form search\n.*query:search.*搜索.*submit:\d+.*\n:::\n:::form selection/)
  const search = Number(markdown.match(/\[搜索\]\(submit:(\d+)\)/)?.[1])
  const save = Number(markdown.match(/\[确认选择\]\(submit:(\d+)\)/)?.[1])
  assert.throws(() => prepareAction(raw, 3, { action: save, fields: { query: '键盘' } }), InvalidSelection)
  assert.throws(() => prepareAction(raw, 3, { fields: { query: '键盘' } }), InvalidSelection)
  const find = prepareAction(raw, 3, { action: search, fields: { query: '键盘' } })
  assert.equal((await request('/mdui/action', { ...find, fields: { 'quantity.1': 1 } })).status, 400)
  const response = await request('/mdui/action', find)
  assert.equal(response.status, 200)
  const filtered = await response.text()
  assert.match(filtered, /机械键盘/)
  assert.doesNotMatch(filtered, /无线鼠标/)
})
