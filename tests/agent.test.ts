import { agentFor } from './agent-fixture'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { config, scripted, click, call, report } from './pi-stream'
import { createSession } from '../examples/commerce/server'


test('模型只拿到 Markdown，按当前页面执行并累计用量', async () => {
  const session = createSession()
  await session.execute('open("/users")', session.snapshot.version, '测试')
  const agent = await agentFor(session, config, scripted([
    call('submit', { fields: { query: '张三' } }), click(5), call('review', { decision: 'submit', done: false }), report('done'),
  ], 42))
  await agent.run('禁用张三')
  const pages = agent.status.rounds.map(r => r.markdown)
  assert.equal(pages.length, 4)
  assert.equal(agent.status.runtime, 'Pi Agent')
  assert.match(pages[2], /确认禁用/)
  assert.match(pages[3], /张三 管理员 禁用/)
  assert.equal(agent.status.tokens, 168)
  assert.equal(agent.status.running, false)
  assert.match(session.snapshot.entries.at(-1)!.message, /张三 已禁用/)
  assert(!JSON.stringify(session.snapshot).includes(config.apiKey))
})

test('只接受白名单动作，模型不能注入其他指令或执行不存在的按钮', async () => {
  const session = createSession()
  const agent = await agentFor(session, config, scripted([call('execute', {}), click(999)]))
  await agent.run('未知动作')
  assert.equal(session.snapshot.version, 1)
  assert.equal(session.snapshot.entries.at(-1)?.ok, false)
})

test('停止或中途切页后丢弃迟到的模型回复', async () => {
  for (const stop of [true, false]) {
    const session = createSession()
    await session.execute('open("/users")', session.snapshot.version, '测试')
    const agent = await agentFor(session, config, scripted(async () => {
      if (!stop) await session.execute('fill(1, "李四")', session.snapshot.version, '人类')
      return call('submit', {action:3})
    }))
    const task = agent.run('新增用户')
    if (stop) agent.stop()
    await task
    assert.equal(session.snapshot.page.kind, 'list')
    assert.equal(agent.status.running, false)
    assert.equal(session.snapshot.entries.at(-1)?.ok, false)
  }
})

async function customerDraft() {
  const session = createSession()
  const { snapshot } = session
  for (const command of ['open("/customers")', 'fill(2, "金卡")', 'click(3)', 'fill(1, "测试草稿")']) {
    const result = await session.execute(command, snapshot.version, '测试')
    assert.equal(result.status, 200, result.message)
  }
  assert(snapshot.page.kind === 'form')
  return { session, snapshot, cancel: snapshot.page.cancel.ref }
}

test('取消新增客户必须执行点击，即使第一轮直接回复已取消也要纠正并保留列表筛选', async () => {
  const { session, snapshot, cancel } = await customerDraft()
  const version = snapshot.version
  const agent = await agentFor(session, config, scripted([
    '{"answer":"已取消，未保存新增客户。"}', click('取消', true),
  ]))
  await agent.run('取消吧，不存了')
  assert.equal(agent.status.calls, 2)
  assert.match(agent.status.rounds[0].markdown, /^# 新增客户/)
  assert.match(agent.status.rounds[0].markdown, /姓名 = "测试草稿" \(必填\)/)
  assert.equal(agent.status.outcome, 'executed')
  assert.equal(agent.status.rounds[0].reply, '{"answer":"已取消，未保存新增客户。"}')
  assert.equal(agent.status.rounds[0].result, undefined)
  assert.match(agent.status.rounds[1].result!, /当前页面「客户管理」/)
  assert.deepEqual(agent.status.rounds.map(r => r.commands), [[], ['click(' + cancel + ')']])
  assert.equal(snapshot.version, version + 1)
  assert.equal(snapshot.page.kind, 'list')
  assert.equal(snapshot.page.path, '/customers')
  assert.match(snapshot.markdown, /等级 = "金卡"/)
  assert.match(snapshot.entries.at(-1)!.message, /已取消新增.*未保存客户/)
  await session.execute('open("/customers")', snapshot.version, '测试')
  assert.match(snapshot.markdown, /客户列表 \(24\)/)
  assert.doesNotMatch(snapshot.markdown, /测试草稿/)
  await session.execute('open("/users")', snapshot.version, '测试')
  assert.match(snapshot.markdown, /用户列表 \(24\)/)
})

test('任何页面都不能用纯文字或无回执的 done 宣告操作成功', async () => {
  const session = createSession()
  const { snapshot } = session
  for (const step of ['已切换页面', report('done'), call('submit',{info:'结果',action:3}), [call('submit', {action:3}),report('done')]]) {
    const agent = await agentFor(session, config, scripted([step,step], 4))
    await agent.run('进入客户管理')
    assert.equal(agent.status.calls, 2)
    assert.equal(snapshot.version, 1)
    assert.equal(snapshot.entries.at(-1)?.ok, false)
  }
})

test('查询和追问允许零操作，且不会被标为执行回执', async () => {
  const { session, snapshot } = await customerDraft()
  const version = snapshot.version
  const steps = [report('info', '普通、银卡、金卡'), report('ask', '要填写哪个城市？')]
  const agent = await agentFor(session, config, scripted(steps))
  await agent.run('等级有哪些？')
  assert.equal(agent.status.outcome, 'info')
  assert.match(snapshot.entries.at(-1)!.command, /^查询回答 · 0 步/)
  await agent.run('帮我填个城市')
  assert.equal(agent.status.outcome, 'ask')
  assert.match(snapshot.entries.at(-1)!.command, /^需要补充 · 0 步/)
  assert.equal(snapshot.version, version)
})

test('回执由执行器生成，不能跨任务复用，也不能复用失败操作之前的回执', async () => {
  const session = createSession()
  const { snapshot } = session
  const done = report('done')
  const agent = await agentFor(session, config, scripted([
    click('客户管理', true), done, done,
    click('新增客户'), call('submit', { fields: { name: '阿明', level: '不存在的等级' }, action: 4, done: true }), done,
  ]))
  await agent.run('打开客户管理')
  assert.match(snapshot.entries.at(-1)!.command, /^执行回执 · 1 步/)
  assert.match(snapshot.entries.at(-1)!.message, /当前页面「客户管理」/)
  await agent.run('查找客户')
  assert.equal(snapshot.entries.at(-1)?.ok, false)
  await agent.run('新建客户')
  assert.equal(snapshot.entries.at(-1)?.ok, false)
  assert.match(snapshot.markdown, /姓名 = ""/)
  assert.equal(snapshot.page.kind, 'form')
})

test('进入确认页时，即使带 done 也不能报告执行完成', async () => {
  const session = createSession()
  const agent = await agentFor(session, config, scripted([
    click('用户管理'), click('张三/禁用', true), report('done'), report('done'),
  ]))
  await agent.run('禁用张三')
  assert.equal(session.snapshot.page.kind, 'confirm')
  assert.equal(session.snapshot.entries.at(-1)?.ok, false)
  assert.match(session.snapshot.entries.at(-1)!.message, /没有可用的执行回执/)
})

test('最后一步刚好进入确认页时忽略 done，必须由 review 决定是否提交', async () => {
  for (const decision of ['stop', 'submit'] as const) {
    const session = createSession()
    const agent = await agentFor(session, config, scripted([
      click('用户管理'), click('张三/禁用', true),
      call('review', { decision }),
    ]))
    await agent.run(decision === 'stop' ? '预览禁用张三' : '禁用张三')
    const { snapshot } = session
    assert.equal(agent.status.calls, 3)
    assert.match(agent.status.rounds[2].markdown, /确认禁用/)
    if (decision === 'stop') {
      assert.equal(agent.status.outcome, 'pending')
      assert.equal(snapshot.page.kind, 'confirm')
      assert.match(snapshot.entries.at(-1)!.message, /未提交/)
      assert.deepEqual(agent.status.rounds[2].commands, [])
      await session.execute('back()', snapshot.version, '测试')
      assert.match(snapshot.markdown, /张三 管理员 正常/)
    } else {
      assert.equal(agent.status.outcome, 'executed')
      assert.equal(agent.status.rounds[2].commands.length, 1)
      assert.match(snapshot.markdown, /张三 管理员 禁用/)
    }
  }
})

test('进入订单核对页后 report done 不能复用上一轮的执行回执', async () => {
  const session = createSession()
  const agent = await agentFor(session, config, scripted([
    click('订单查询'), click('#1001/发货'), report('done'), report('done'),
  ]))
  await agent.run('发货订单 #1001')
  assert.equal(agent.status.outcome, 'error')
  assert.equal(session.snapshot.page.kind, 'confirm')
  assert.match(session.snapshot.entries.at(-1)!.message, /没有可用的执行回执/)
  await session.execute('back()', session.snapshot.version, '测试')
  assert.match(session.snapshot.markdown, /#1001 .*待发货/)
})

test('模型返回时用户已关闭表单，过期的取消点击不能落到客户列表', async () => {
  const { session, snapshot, cancel } = await customerDraft()
  const agent = await agentFor(session, config, scripted(async () => {
    await session.execute('back()', snapshot.version, '人类')
    return call('submit', {action:cancel})
  }))
  await agent.run('取消吧，不存了')
  assert.deepEqual(agent.status.rounds[0].commands, [])
  assert.equal(snapshot.page.kind, 'list')
  assert.equal(snapshot.entries.at(-1)?.ok, false)
})

test('Pi 收到带文字的完成报告时保留查询内容，不能把文字当成执行回执', async () => {
  const session = createSession()
  const agent = await agentFor(session, config, scripted([
    click(3), report('done', '张三来自上海'),
  ]))
  await agent.run('查询客户张三的城市')
  assert.equal(agent.status.outcome, 'info')
  assert.deepEqual(agent.status.rounds[0].commands, ['click(3)'])
  assert.equal(session.snapshot.entries.at(-1)?.message, '张三来自上海')
})

test('任务停止后，即便旧模型返回动作也不影响新任务', async () => {
  const session = createSession()
  let signalReady!: () => void
  let resume!: () => void
  const ready = new Promise<void>(resolve => { signalReady = resolve })
  const release = new Promise<void>(resolve => { resume = resolve })
  let aborted = false
  let readyStarted = false
  const agent = await agentFor(session, config, scripted(async (_, signal) => {
    if (!readyStarted) {
      readyStarted = true
      signalReady()
      await release
      aborted = signal?.aborted ?? false
      return call('submit', {action:5})
    }
    return call('submit', { action: 3, done: true })
  }))
  const first = agent.run('打开用户管理')
  await ready
  agent.stop()
  await agent.run('打开客户管理')
  resume()
  await first
  assert(aborted)
  assert.equal(agent.status.outcome, 'executed')
  assert.equal(agent.status.calls, 1)
  assert.equal(session.snapshot.page.path, '/customers')
})

test('Pi 可以分步暂存字段并一次提交，本地编辑不执行后端操作', async () => {
  const session = createSession()
  const agent = await agentFor(session, config, scripted([
    click('用户管理'), click('张三/编辑'),
    call('draft', { op: 'clear', name: 'name' }),
    call('draft', { op: 'reset', form: 'edit' }),
    call('draft', { op: 'fill', name: 'name', value: '张三丰' }),
    call('draft', { op: 'select', name: 'role', value: '访客' }),
    call('submit', { action: 3, done: true }),
  ]))
  await agent.run('分步填写张三的姓名为张三丰、角色为访客，再保存')
  assert.equal(agent.status.outcome, 'executed')
  assert.equal(agent.status.requests!.length, 4)
  assert.equal(session.snapshot.version, 4)
  const rounds = agent.status.rounds
  assert.match(rounds[3].markdown, /姓名 = ""/)
  assert.equal(rounds[4].markdown, rounds[2].markdown)
  assert.match(rounds[6].markdown, /本地草稿（未提交）/)
  assert.match(rounds[6].markdown, /姓名 = "张三丰"/)
  assert.match(rounds[6].markdown, /角色 = "访客"/)
  assert.match(session.snapshot.markdown, /101 张三丰 访客/)
  assert.deepEqual(JSON.parse(agent.status.requests!.at(-1)!.body!).fields, { name: '张三丰', role: '访客' })
})

test('核对页隔离普通操作，停留不点击，返回只点击取消', async () => {
  const session = createSession()
  const tools: string[][] = []
  const plans = [
    click('用户管理'), click('张三/禁用'), call('review', { decision: 'stop' }),
    call('submit', { action: 1 }), call('review', { decision: 'back' }),
  ]
  const agent = await agentFor(session, config, scripted(context => {
    const system = context.messages[0]
    assert(system.role === 'system')
    tools.push(system.toolsAdded?.map(t => t.name) ?? [])
    const plan = plans.shift()!
    return typeof plan === 'function' ? plan(context) : plan
  }))
  await agent.run('预览禁用张三')
  const { snapshot } = session
  assert.equal(snapshot.page.kind, 'confirm')
  assert.deepEqual(tools, [['submit', 'report'], ['submit', 'draft', 'report'], ['review', 'report']])
  assert.deepEqual(agent.status.rounds[2].commands, [])
  const version = snapshot.version
  const cancel = snapshot.page.cancel.ref
  await agent.run('退出核对页')
  assert.deepEqual(agent.status.rounds.map(r => r.commands), [[], ['click(' + cancel + ')']])
  assert.equal(snapshot.version, version + 1)
  assert.equal(snapshot.page.kind, 'list')
  assert.match(snapshot.markdown, /张三 管理员 正常/)
})
