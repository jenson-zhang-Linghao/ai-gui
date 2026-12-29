import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseForms, parseReferences, resolveReference } from '@linghao-ai/mdui/protocol'
import { middleware as shop } from '../examples/commerce/server'
import { middleware as tasks } from '../examples/tasks/server'
import { paths } from '../examples/commerce/routes'
import { manifest } from '../examples/tasks/routes'
import { client } from './http'

for (const [name, middleware, routes] of [
  ['商城', shop, paths],
  ['任务中心', tasks, manifest.paths],
] as const) {
  test(name + '每个路由的 HTML 和 MDL 字段、操作和表单归属一致', async () => {
    for (const path of routes) {
      const request = client(middleware())
      if (path !== '/') {
        const opened = await request('/mdui/action', { version: 1, command: 'open("' + path + '")' })
        assert.equal(opened.status, 200, path)
      }
      const html = await (await request('/mdui/view')).text()
      const { markdown } = parseReferences(await (await request('/mdui/page')).text())
      assert.ok(markdown.split('\n')[1].startsWith(path + ' · v'), path)
      assert.doesNotMatch(markdown, /<button|<input|<table|<form|\u0000/)
      const fields = [...html.matchAll(/<(?:input|select)\b[^>]*name="fields\.([^"]+)"[^>]*>/g)]
      const buttons = [...html.matchAll(/<button\b[^>]*value="click\((\d+)\)"[^>]*>/g)]
      const form = (tag: string) => / form="gui-form-([^"]+)"/.exec(tag)?.[1] ?? ''
      const rendered = new Set([
        ...fields.map(([tag, key]) => form(tag) + ':field:' + key),
        ...buttons.map(([tag, ref]) => form(tag) + ':button:' + ref),
      ])
      // A click inside an MDL form does not submit its fields. Only submit buttons own an HTML form.
      const declared = parseForms(markdown).flat().map(token => (token.kind === 'click' ? '' : token.form ?? '') +
        (token.kind === 'field' ? ':field:' + token.name : ':button:' + token.ref))
      assert.deepEqual([...rendered].sort(), declared.sort(), path)
    }
  })
}

test('客户编辑由 MDL 定位表单，HTML 保存的资料也出现在用户列表中', async () => {
  const request = client(shop())
  await request('/mdui/action', { version: 1, actions: ['客户管理', '#101/编辑'] })
  const { markdown } = parseReferences(await (await request('/mdui/page')).text())
  const save = /\[保存\]\(submit:(\d+)\)/.exec(markdown)![1]
  assert.match(markdown, /:::form edit\n\[name:text\].*\n\[city:text\].*\n\[level:select\]/)
  const form = new URLSearchParams({ version: '3', 'fields.name': '甲乙', 'fields.city': '杭州',
    'fields.level': '金卡', command: 'click(' + save + ')' })
  const html = await request('/mdui/ui-action', form.toString())
  assert.match(await html.text(), /甲乙.*杭州/)
  const users = await request('/mdui/action', { version: 4, command: 'open("/users")' })
  assert.match(await users.text(), /101 甲乙 管理员 正常/)
})

test('任务日期与完成状态跨模板保留，MDL 恢复后 HTML 回到待办', async () => {
  const request = client(tasks())
  await request('/mdui/action', { version: 1, command: 'open("/plan")' })
  await request('/mdui/ui-action', 'version=2&fields.plannedDate.1=2028-02-29')
  const plan = parseReferences(await (await request('/mdui/page')).text())
  assert.match(plan.markdown, /已安排 1\s+待安排 1/)
  const complete = /#1 .*2028-02-29.*\[完成\]\(click:(\d+)\)/.exec(plan.markdown)![1]
  assert.equal((await request('/mdui/action', { version: 3, view: plan.view, ...resolveReference(plan, Number(complete), 'click') })).status, 200)
  await request('/mdui/action', { version: 4, command: 'open("/done")' })
  assert.match(await (await request('/mdui/view')).text(), /<s>整理会议记录<\/s>.*2028-02-29/)
  const done = parseReferences(await (await request('/mdui/page')).text())
  const restore = /整理会议记录 #1 2028-02-29 \[恢复\]\(click:(\d+)\)/.exec(done.markdown)![1]
  assert.equal((await request('/mdui/action', { version: 5, view: done.view, ...resolveReference(done, Number(restore), 'click') })).status, 200)
  await request('/mdui/action', { version: 6, command: 'open("/tasks")' })
  assert.match(await (await request('/mdui/view')).text(), /<td>整理会议记录<\/td>.*2028-02-29/)
})
