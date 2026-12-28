// Live, billable check. Each task gets fresh in-memory fixtures and never touches the browser session.
import assert from 'node:assert/strict'
import { createMiddleware } from '@linghao-ai/ai-gui/server'
import { listen } from './shared/fixture-server.ts'
import { commerce } from './commerce/app.ts'
import { createAgent } from './shared/adapters/pi-agent.ts'
import { createSession } from './commerce/server.ts'

const scenarios = [
  {
    name: '表单操作', path: '/customers', task: '取消吧，不存了',
    prepare: async (session, agent) => {
      const { snapshot } = session
      const ref = snapshot.markdown.match(/\[新增客户\]\(click:(\d+)\)/)?.[1]
      assert(ref)
      await agent.run('新增客户')
      assert.deepEqual(agent.status.rounds.flatMap(r => r.commands), ['click(' + ref + ')'])
      assert.match(snapshot.markdown, /^# 新增客户/)
      assert.match(snapshot.markdown, /姓名 = ""/)
      assert.match(snapshot.markdown, /城市 = ""/)
      console.log('打开空白表单', agent.status.calls + ' 次调用', agent.status.tokens + ' tokens', snapshot.entries.at(-1).message)
    },
    check: (md, answer, entries, rounds) => {
      const button = rounds[0].markdown.match(/\[取消\]\(click:(\d+)\)/)?.[1]
      assert(button)
      assert.deepEqual(rounds.flatMap(r => r.commands), ['click(' + button + ')'])
      assert.match(md, /客户列表 \(24\)/)
      assert(!entries.some(e => !e.note && e.message.startsWith('已新增客户')))
    },
  },
  {
    name: '菜单选页查单', path: '/', task: '张三是哪座城市的客户，会员等级是什么？再列出他的所有订单，核对总金额。',
    check: (md, answer, entries, rounds) => {
      assert.match(rounds[0].markdown, /^# 功能菜单/)
      const target = rounds[0].markdown.match(/\[客户管理\]\(click:(\d+)\)/)?.[1]
      assert(target)
      assert.equal(rounds[0].commands[0], 'click(' + target + ')')
      assert.match(md, /UID:101/)
      for (const value of ['上海','金卡','1001','1007','1013','787']) assert(answer.includes(value), value)
    },
  },
  {
    name: '按客户统计后查单', path: '/stats', task: '请把经营统计的分组切换到按客户，查看张三的已收款和应付金额，再进入张三的订单列表，列出每笔订单的单号、状态和金额，核对应付与已收款。',
    check: (md, answer, entries) => {
      assert(entries.some(e => e.message === '按客户统计'))
      assert.match(md, /UID:101/)
      for (const value of ['1001','1007','1013','787','528']) assert(answer.includes(value), value)
    },
  },
  {
    name: '按状态查单', path: '/stats', task: '在经营统计中查看待付款的订单总金额，然后进入对应订单列表，列出订单号、客户和各笔金额并核对合计',
    check: (md, answer) => {
      assert.match(md, /状态 = "待付款"/)
      for (const value of ['1002','1007','1011','1016','826']) assert(answer.includes(value), value)
    },
  },
  {
    name: '客户查单', path: '/customers', task: '从客户管理查询张三的等级和城市，进入他的订单列表，列出所有单号、状态和金额，核对有效订单总额',
    check: (md, answer) => {
      assert.match(md, /UID:101/)
      for (const value of ['上海','金卡','1001','1007','1013','787']) assert(answer.includes(value), value)
    },
  },
  {
    name: '新增客户并开单', path: '/customers', task: '新增客户周小雨，城市杭州，等级银卡，保存后为她开单，买 1 个电脑支架，门店自提，停在核对页',
    check: (md, answer, entries) => {
      assert.match(md, /^# 核对订单/)
      assert.match(md, /周小雨 \(#125\)/)
      assert.match(md, /电脑支架 × 1/)
      assert.match(md, /门店自提/)
      assert.match(md, /应付合计 ¥89.00/)
      assert.equal(entries.filter(e => !e.note && e.message.startsWith('已新增客户')).length, 1)
      assert(!entries.some(e => !e.note && e.message.startsWith('已创建订单')))
    },
  },
  {
    name: '多商品下单', path: '/orders', task: '给张三创建订单：2 个无线鼠标、1 个机械键盘，选满600减80，门店自提，不付款',
    check: (md, answer, entries, rounds) => {
      assert.match(md, /#1019 .*\[张三\]\(click:\d+\) ¥577.00 待付款/)
      const review = rounds.find(r => r.markdown.startsWith('# 核对订单'))?.markdown
      for (const value of ['无线鼠标 × 2','机械键盘 × 1','满600减80','门店自提']) assert(review?.includes(value), value)
      assert.equal(entries.filter(e => !e.note && e.message.startsWith('已创建订单')).length, 1)
    },
  },
]
const selected = process.argv[2]
for (const scenario of scenarios) {
  if (selected && selected !== scenario.name) continue
  const session = createSession()
  const api = await listen(createMiddleware(commerce, {}, session))
  const agent = createAgent(api.origin, { note: session.note }, undefined, undefined, '禁止擅自付款。')
  try {
    assert(agent.status.ready, '请先配置 DeepSeek')
    if (scenario.path !== '/') await session.execute('open("' + scenario.path + '")', session.snapshot.version, '测试')
    await scenario.prepare?.(session, agent)
    await agent.run(scenario.task)
    const { entries, markdown } = session.snapshot
    const last = entries.at(-1)
    const { rounds, calls, tokens } = agent.status
    console.log(scenario.name, calls + ' 次调用', tokens + ' tokens', rounds.map(r => r.mode + '/' + r.commands.length).join(' → '))
    console.log(last.message)
    assert(last.note && last.ok)
    scenario.check(markdown, last.message, entries, rounds)
    console.log('通过')
  } catch (error) {
    console.error('未通过', error.message.slice(0, 280))
    for (const { reply, cut } of agent.status.rounds) console.error(reply.slice(0, 180), cut ?? '')
    process.exitCode = 1
  } finally { api.close() }
}
