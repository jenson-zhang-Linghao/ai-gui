import { agentFor } from './agent-fixture'
import { parseForms, parseLine } from '@linghao-ai/ai-gui'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from '../examples/commerce/server'
import { config, scripted, call, report } from './pi-stream'
import { visibleControls } from '@linghao-ai/ai-gui'

async function setup() {
  const session = createSession()
  const { snapshot } = session
  const run = async (cmd: string) => {
    const result = await session.execute(cmd, snapshot.version, '测试')
    assert.equal(result.status, 200, result.message)
    const refs = snapshot.markdown.split('\n').flatMap(parseLine).map(t => t.kind === 'field' ? t.name : t.ref)
    assert.deepEqual(refs, visibleControls(snapshot.page).map(c => c.name ?? c.ref))
    return snapshot.markdown
  }
  const click = (label: string, contains = '') => {
    const line = snapshot.markdown.split('\n').find(l => l.includes(contains) && l.includes('[' + label + ']('))
    assert(line, '缺少操作 ' + label)
    const link = parseLine(line).find(t => t.kind !== 'field' && t.label === label)
    assert(link && link.kind !== 'field')
    const ref = link.ref
    return run('click(' + ref + ')')
  }
  await click('用户管理')
  function quantity(value: number, id?: number) {
    const field = visibleControls(snapshot.page).find(c => id ? c.name === 'quantity.' + id : c.type === 'quantity')
    assert(field, '缺少商品数量字段')
    return 'fill(' + field.ref + ', "' + value + '")'
  }
  return { ...session, run, click, quantity }
}

test('按用户 ID 查单，跳转后旧版本失效，返回保留筛选', async () => {
  const { click, run, execute, snapshot } = await setup()
  await run('fill(1, "张三")')
  const old = snapshot.version
  const orders = await click('订单', '张三 管理员')
  assert.match(orders, /UID:101/)
  for (const id of [1001, 1007, 1013]) assert.match(orders, new RegExp('#' + id))
  assert(!orders.includes('#1002'))
  assert.equal((await execute('click(5)', old, '测试')).status, 409)
  assert.match(await run('back()'), /搜索姓名或 ID = "张三"/)
})

test('取消、确认发货和返回页面不会重置订单状态', async () => {
  const { run, click } = await setup()
  await click('订单查询')
  await click('发货', '#1001')
  assert.match(await click('返回列表'), /#1001 .*待发货/)
  await click('发货', '#1001')
  assert.match(await click('确认发货'), /#1001 .*已发货/)
  await click('详情', '#1001')
  assert.match(await click('查看用户'), /101 张三 管理员/)
  assert.match(await run('back()'), /#1001 .*已发货/)
  await click('完成', '#1001')
  assert.match(await click('确认完成'), /#1001 .*已完成/)
  await run('open("/orders")')
  assert.match(await run('read()'), /#1001 .*已完成/)
})

test('用户重名时用 UID 区分，新增订单并核对金额、取消及重置', async () => {
  const { run, click, reset, quantity } = await setup()
  await click('新增用户')
  await run('fill(1, "张三")')
  await click('保存')
  assert.match(await click('订单', '125 张三'), /无匹配记录/)
  await click('新增订单')
  await click('选择商品')
  await run(quantity(1, 2))
  await click('确认选择')
  await click('核对订单')
  assert.match(await click('确认创建'), /#1019 .*\[张三\]\(click:\d+\) ¥399.00 待付款/)
  await click('取消', '#1019')
  await click('确认取消')
  assert.match(await click('张三', '#1019'), /125 张三 访客/)
  const list = await click('订单', '125 张三')
  assert.match(list, /#1019 .*已取消/)
  assert(!list.includes('#1001'))
  reset()
  assert(!(await run('open("/orders")')).includes('#1019'))
})

test('模型跨页只有任务、Markdown 与动作历史，保留来源行上的角色', async () => {
  const session = createSession()
  await session.execute('open("/users")', session.snapshot.version, '测试')
  const inputs: string[] = []
  const agent = await agentFor(session, config, scripted(({ messages }) => {
    const data = JSON.stringify(messages)
    inputs.push(data)
    if (inputs.length === 1) {
      const ref = data.match(/101 张三 .*?\[订单\]\(click:(\d+)\)/)
      return call('submit', { action: Number(ref?.[1]) })
    }
    return report('info', '管理员，3 笔订单')
  }))
  await agent.run('查询张三的角色和订单')
  assert.equal(inputs.length, 2)
  assert.match(inputs[1], /# 订单查询/)
  assert.match(inputs[1], /张三 管理员/)
  assert.doesNotMatch(inputs[1], /# 用户管理|role":"system".*apiKey|<table|toolbar|background/)
  assert.equal(session.snapshot.entries.at(-1)?.message, '管理员，3 笔订单')
})

test('商品弹窗只暴露当前层，搜索翻页保留暂存项，返回或取消不改父级', async () => {
  const { run, click, execute, snapshot, quantity } = await setup()
  await click('订单查询')
  const original = await click('新增订单')
  const oldVersion = snapshot.version
  const picker = await click('选择商品')
  assert(!picker.includes('选择客户') && !picker.includes('订单列表'))
  assert.equal((await execute('click(1)', oldVersion, '测试')).status, 409)
  assert.equal((await execute('open("/users")', snapshot.version, '测试')).status, 400)
  assert.equal((await execute(quantity(100, 1), snapshot.version, '测试')).status, 400)
  await run(quantity(2, 1))
  assert.match(await click('下一页'), /售罄/)
  await run('fill(1, "便携硬盘")')
  assert.match(await run(quantity(1)), /已选 2 种 \/ 3 件 ¥827.00/)
  assert.match(await run('fill(1, "鼠标")'), /已选 无线鼠标.*数量 = 2/)
  assert.equal((await run('back()')).replace(/· v\d+/, ''), original.replace(/· v\d+/, ''))
  await click('选择客户')
  await click('选择', '李四')
  assert.match(await click('取消'), /客户 尚未选择/)
})

test('多商品、满减与配送费用联动，二次核对后库存扣减，模拟付款后可发货', async () => {
  const { run, click, snapshot, execute, quantity } = await setup()
  await click('订单', '101 张三')
  await click('新增订单')
  assert.equal((await execute('click(' + snapshot.markdown.match(/\[核对订单\]\(submit:(\d+)\)/)![1] + ')', snapshot.version, '测试')).status, 400)
  await click('选择商品')
  await run(quantity(2, 1))
  await run(quantity(1, 2))
  assert.match(await click('确认选择'), /应付合计 ¥657.00/)
  await click('选择优惠券')
  await click('选择', '满600减80')
  assert.match(await click('确认选择'), /应付合计 ¥577.00/)
  assert.match(await run('fill(3, "1")'), /不使用优惠券/)
  await click('选择配送')
  await click('选择', '加急快递')
  await run('fill(4, "张三")')
  await run('fill(5, "13800000000")')
  await run('fill(6, "演示地址")')
  assert.match(await click('确认选择'), /应付合计 ¥548.00/)
  await click('核对订单')
  assert.match(await click('返回编辑'), /应付合计 ¥548.00/)
  assert.match(await click('核对订单'), /加急快递.*演示地址/)
  assert.match(await click('确认创建'), /#1019 .*\[张三\]\(click:\d+\) ¥548.00 待付款/)
  await click('详情', '#1019')
  await click('模拟付款')
  assert.match(await click('确认模拟付款'), /#1019 .*待发货/)
  await click('新增订单')
  assert.match(await click('选择商品'), /无线鼠标.*库存 21/)
})

test('编辑待付款订单可释放库存，取消订单归还占用的数量', async () => {
  const { run, click } = await setup()
  await click('订单查询')
  await click('详情', '#1002')
  await click('编辑订单')
  await run('fill(3, "2")')
  await click('核对订单')
  assert.match(await click('确认修改'), /#1002 .*¥798.00/)
  await click('新增订单')
  assert.match(await click('选择商品'), /机械键盘.*库存 8/)
  await run('back()')
  await run('back()')
  await click('取消', '#1002')
  await click('确认取消')
  await click('新增订单')
  assert.match(await click('选择商品'), /机械键盘.*库存 10/)
})

test('Agent 根据商品页两次返回的 AIML 分别搜索与确认，重新解析变化的提交编号', async () => {
  const session = createSession()
  const refs: number[] = []
  const agent = await agentFor(session, config, scripted([
    ({ messages }) => {
      const message = messages.at(-1)
      assert(message && typeof message.content === 'string')
      const tokens = parseForms(message.content).flat()
      const search = tokens.find(t => t.form === 'search' && t.kind === 'submit')
      const save = tokens.find(t => t.form === 'selection' && t.kind === 'submit')
      assert(search?.kind === 'submit' && save?.kind === 'submit')
      assert.doesNotMatch(message.content, /view=|action:picker\.search/)
      refs.push(save.ref)
      return call('submit', { action: search.ref, fields: { query: '机械键盘' } })
    },
    ({ messages }) => {
      const message = messages.at(-1)
      assert(message && typeof message.content === 'string')
      const tokens = parseForms(message.content).flat().filter(t => t.form === 'selection')
      const save = tokens.find(t => t.kind === 'submit')
      const fields = tokens.filter(t => t.kind === 'field')
      assert(save?.kind === 'submit')
      assert.deepEqual(fields.map(t => t.name), ['quantity.2'])
      refs.push(save.ref)
      return call('submit', { action: save.ref, fields: { [fields[0].name]: 2 }, done: true })
    },
  ]))
  await session.execute('open("/orders/new")', 1, '测试')
  const open = parseLine(session.snapshot.markdown).find(t => t.label === '选择商品')
  assert(open?.kind === 'click')
  await session.execute('click(' + open.ref + ')', session.snapshot.version, '测试')
  await agent.run('搜索机械键盘，选择两件并确认选择')
  assert.equal(refs.length, 2)
  assert.notEqual(refs[0], refs[1])
  assert.equal(session.snapshot.page.title, '新增订单')
  assert.match(session.snapshot.markdown, /机械键盘.*数量 = 2/)
})
