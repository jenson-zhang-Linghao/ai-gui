import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseReferences, resolveReference } from '@linghao-ai/mdui/protocol'
import { middleware } from '../examples/commerce/server'
import { client } from './http'

test('订单的 HTML 表格和 MDL 逐行排版独立，客户、详情、状态操作与翻页编号一致', async () => {
  const request = client(middleware())
  const html = await (await request('/mdui/ui-action', 'version=1&command=open(%22%2Forders%22)')).text()
  const doc = parseReferences(await (await request('/mdui/page')).text())
  const { markdown } = doc
  assert.match(html, /<th>商品 \/ 单号<\/th><th>客户 \/ 应付<\/th>/)
  assert.match(markdown, /单号  商品  客户  应付  状态  操作\n#1001 无线鼠标 \[张三\]\(click:\d+\) ¥129.00 待发货/)
  assert.doesNotMatch(markdown, /<table|<button|orders-list/)
  const rows = [...html.matchAll(/<tr data-order="(\d+)">(.*?)<\/tr>/g)]
  assert.equal(rows.length, 6)
  for (const [, id, row] of rows) {
    const line = markdown.split('\n').find(s => s.startsWith('#' + id + ' '))!
    const buttons = [...row.matchAll(/value="click\((\d+)\)"[^>]*>([^<]+)<\/button>/g)]
    assert.ok(buttons.length >= 2)
    assert.deepEqual(buttons.map(([, ref, label]) => [ref, label]),
      [...line.matchAll(/\[([^\]]+)\]\(click:(\d+)\)/g)].map(([, label, ref]) => [ref, label]))
  }
  const next = /\[下一页\]\(click:(\d+)\)/.exec(markdown)![1]
  const second = await request('/mdui/action', { version: 2, view: doc.view, ...resolveReference(doc, Number(next), 'click') })
  assert.match(await second.text(), /第 2\/3 页/)
  const page = await (await request('/mdui/view')).text()
  assert.match(page, /data-order="1007"/)
  assert.doesNotMatch(page, /data-order="1001"/)
})

test('HTML 筛选、MDL 发货、HTML 确认后两端读取同一笔更新，空结果不保留行操作', async () => {
  const request = client(middleware())
  const read = async () => parseReferences(await (await request('/mdui/page')).text()).markdown
  await request('/mdui/ui-action', 'version=1&command=open(%22%2Forders%22)')
  await request('/mdui/ui-action', 'version=2&fields.query=%231001&fields.status=待发货')
  const doc = parseReferences(await (await request('/mdui/page')).text())
  const filtered = doc.markdown
  assert.match(filtered, /订单列表 \(1\)/)
  assert.match(filtered, /应付总额 ¥129.00/)
  const ship = /\[发货\]\(click:(\d+)\)/.exec(filtered)![1]
  const confirm = await request('/mdui/action', { version: 3, view: doc.view, ...resolveReference(doc, Number(ship), 'click') })
  const dialog = parseReferences(await confirm.text()).markdown
  assert.doesNotMatch(dialog, /订单列表|筛选与操作|分页/)
  const ref = /\[确认发货\]\((?:click|submit):(\d+)\)/.exec(dialog)![1]
  const result = await request('/mdui/ui-action', 'version=4&command=click(' + ref + ')')
  assert.match(await result.text(), /没有匹配的订单/)
  const empty = await read()
  assert.match(empty, /无匹配记录/)
  assert.doesNotMatch(empty, /\[详情\]/)
  const updated = await request('/mdui/ui-action', 'version=5&fields.status=全部')
  assert.match(await updated.text(), /data-order="1001".*已发货/)
  assert.match(await read(), /#1001 .*已发货 \[详情\].*\[完成\]/)
})
