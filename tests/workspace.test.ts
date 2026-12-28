import { agentFor } from './agent-fixture'
import { parseLine } from '@linghao-ai/ai-gui'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from '../examples/commerce/server'
import { config, scripted, click, call, report } from './pi-stream'
import { executeBatch, markdownUpdate, validateActions, type Action, visibleControls } from '@linghao-ai/ai-gui'

function setup() {
  const session = createSession()
  const { snapshot } = session
  const run = async (...actions: Action[]) => {
    const result = await executeBatch(session, snapshot.version, actions, '测试')
    assert.equal(result.status, 200, result.message)
    assert.deepEqual(snapshot.markdown.split('\n').flatMap(parseLine).map(t => t.kind === 'field' ? t.name : t.ref), visibleControls(snapshot.page).map(c => c.name ?? c.ref))
    return snapshot.markdown
  }
  return { session, snapshot, run }
}

test('新增客户同步账号，开单暂存，核对后统计更新，取消还原', async () => {
  const { session, snapshot, run } = setup()
  await run('客户管理', '新增客户')
  assert.match(await run(['姓名','小林'], ['等级','金卡'], ['城市','杭州'], '保存'), /125 小林 金卡 杭州 0 笔/)
  assert.match(await run('用户管理'), /125 小林 访客 正常/)
  await run('客户管理', ['姓名、城市或 ID','杭州'], ['等级','金卡'], '#125/开单')
  assert.equal(snapshot.page.path, '/orders/new')
  assert.match(snapshot.markdown, /客户 小林 \(#125\)/)
  assert.match(await run('back'), /姓名、城市或 ID = "杭州"/)
  const result = await executeBatch(session, snapshot.version, ['小林/开单', '选择商品', ['无线鼠标',2],
    ['机械键盘',1], '确认选择', '选择优惠券', '满600减80/选择', '确认选择', '核对订单', '确认创建'], '测试')
  assert.equal(result.receipts.length, 9)
  assert.equal(snapshot.page.kind, 'confirm')
  assert.match(snapshot.markdown, /应付合计 ¥577.00/)
  assert.match(await run('确认创建'), /#1019 .*\[小林\]\(click:\d+\) ¥577.00 待付款/)
  assert.equal(snapshot.page.path, '/orders')
  const stats = await run('经营统计')
  assert.match(stats, /有效订单 17 笔 · 已收款 ¥2478.00 · 待收款 ¥1403.00/)
  assert.match(await run(['分组','按客户'], ['状态','待付款']), /125 小林 1 ¥577.00 ¥0.00/)
  const drill = await run('小林/查订单')
  assert.match(drill,/UID:125/)
  assert.match(drill,/状态 = "待付款"/)
  assert.match(await run('back'), /分组 = "按客户"/)
  await run('小林/查订单', '#1019/取消')
  await run('确认取消')
  assert.match(await run('经营统计'), /有效订单 16 笔 · 已收款 ¥2478.00 · 待收款 ¥826.00/)
  assert.match(await run('已取消/查订单'), /订单列表 \(3\)/)
})

test('跨页与筛选后的旧编号不复用，失败只保留成功步骤，过期版本拒绝执行', async () => {
  const { session, snapshot } = setup()
  const batch = (...actions: Action[]) => executeBatch(session, snapshot.version, actions, '测试')
  await batch('用户管理')
  const result = await batch([1, '李四'], 5)
  assert.equal(result.status, 400)
  assert.equal(result.receipts.length, 1)
  assert.equal(snapshot.page.kind, 'list')
  assert.equal((await batch('订单管理', 3)).status, 400)
  assert.equal(snapshot.page.path, '/orders')
  const version = snapshot.version
  const bad = await batch('新增订单','选择商品',['机械键盘',99], '确认选择')
  assert.equal(bad.receipts.length, 2)
  assert.equal(bad.status, 400)
  assert.equal(snapshot.page.title, '选择商品')
  assert.equal((await executeBatch(session, version, ['取消'], '测试')).status, 409)
  assert.equal(snapshot.page.title, '选择商品')
  assert.throws(() => validateActions(Array(21).fill('back')))
  assert.throws(() => validateActions([['金额',{}]]))
})

test('增量按行可无损重建页面，切换页面、显式读取或确认时能发全量', async () => {
  const { run, snapshot } = setup()
  await run('用户管理')
  const base = { ...snapshot }
  await run([1, '张三'])
  const patch = markdownUpdate(base, snapshot)
  assert.equal(patch.mode, 'delta')
  const [header, ...changes] = patch.markdown.split('\n')
  const lines = base.markdown.split('\n')
  for (const change of changes) {
    const match = change.match(/^@(\d+) (.*)$/)!
    lines[Number(match[1]) - 1] = match[2]
  }
  lines.length = Number(header.match(/(\d+)行/)![1])
  assert.equal(lines.join('\n'), snapshot.markdown)
  assert.equal(markdownUpdate(base, snapshot, true).mode, 'full')
  await run('经营统计')
  assert.equal(markdownUpdate(base, snapshot).mode, 'full')
})

test('跨页操作必须逐页读取 Markdown，确认提交后返回最新页面', async () => {
  const { session, snapshot } = setup()
  const agent = await agentFor(session, config, scripted([
    click('经营统计'), call('submit', { fields: { group: '按客户' } }), click('张三/查订单'), click('#1001/发货'),
    call('review', { decision: 'submit', done: false }), report('done'),
  ], 5))
  await agent.run('查张三，发货')
  assert.deepEqual(agent.status.rounds.map(r => r.mode), ['full', 'full', 'full', 'full', 'full', 'full'])
  assert.deepEqual(agent.status.rounds.map(r => r.commands.length), [1, 1, 1, 1, 1, 0])
  assert.match(agent.status.rounds[3].markdown, /#1001 .*待发货/)
  assert.match(agent.status.rounds[4].markdown, /确认发货/)
  assert.match(agent.status.rounds[5].markdown, /#1001 .*已发货/)
  assert.equal(agent.status.tokens, 30)
  assert.match(snapshot.markdown, /#1001 .*已发货/)
})

test('Agent 增量保留筛选、表头和编号，并可重读未变行的数据', async () => {
  const { session, snapshot, run } = setup()
  await run('客户管理')
  const agent = await agentFor(session, config, scripted([
    click('张三/编辑'), call('submit', { fields: { city: '杭州' }, action: 4 }), call('read_page', {}),
    report('info', '张三和李四的城市都是杭州'),
  ]))
  await agent.run('把张三的城市改成杭州，再查李四的城市')
  assert.deepEqual(agent.status.rounds.map(r => r.mode), ['full', 'full', 'delta', 'full'])
  const delta = agent.status.rounds[2].markdown
  assert.match(delta, /\/customers · v\d+ · Δ/)
  assert.match(delta, /等级 = "全部"/)
  assert.match(delta, /ID 姓名  等级 \/ 城市/)
  assert.match(delta, /101 张三 金卡 杭州/)
  assert.match(delta, /未变行（仅操作）/)
  assert.match(delta, /102 李四 \[编辑\]\(click:\d+\)/)
  assert.doesNotMatch(delta, /102 李四 银卡 杭州/)
  assert.match(agent.status.rounds[3].markdown, /102 李四 银卡 杭州/)
  const refs = (text: string) => text.split('\n').flatMap(parseLine).map(t => t.kind === 'field' ? t.name : t.ref).sort()
  assert.deepEqual(refs(delta), refs(snapshot.markdown))
})

test('新增同名客户后批次须明确对象，回退时保留筛选和分页', async () => {
  const { session, snapshot, run } = setup()
  await run('客户管理','新增客户')
  await run(['姓名','张三'],'保存')
  const result = await executeBatch(session, snapshot.version, ['张三/开单'], '测试')
  assert.equal(result.status, 400)
  assert.match(result.message, /多个匹配/)
  await run(['等级','普通'],'下一页')
  const base = snapshot.markdown
  await run('新增订单','back')
  assert.equal(snapshot.markdown.replace(/· v\d+/, ''), base.replace(/· v\d+/, ''))
})

test('跨页同名时禁止按名字猜测，列表、选客和统计只接受明确的对象', async () => {
  const { session, snapshot, run } = setup()
  async function ambiguous(selector: string | number) {
    const version = snapshot.version
    const result = await executeBatch(session, version, [selector], '测试')
    assert.equal(result.status, 400, String(selector))
    assert.match(result.message, /多个匹配.*ID/)
    assert.equal(result.receipts.length, 0)
    assert.equal(snapshot.version, version)
    assert.match(snapshot.markdown, /同名/)
  }
  await run('客户管理', '新增客户')
  await run(['姓名','周云'], '保存')
  assert.match(snapshot.markdown, /125 周云/)
  assert.doesNotMatch(snapshot.markdown, /107 周云/)
  await ambiguous('周云/开单')
  const ref = snapshot.markdown.match(/125 周云 .*?\[开单\]\(click:(\d+)\)/)?.[1]
  assert(ref)
  await ambiguous(Number(ref))
  await ambiguous('[' + ref + ']开单')
  assert.match(await run('#125/开单'), /周云 \(#125\)/)
  await run('选择客户')
  await ambiguous('周云/选择')
  await run(['搜索客户或 ID','#107'])
  await ambiguous('周云/选择')
  assert.match(await run('#107/选择', '确认选择'), /周云 \(#107\)/)
  await run('back', '用户管理', ['搜索姓名或 ID','#107'])
  await ambiguous('周云/禁用')
  await ambiguous('禁用')
  assert.match(await run('#107/订单'), /UID:107/)
  await ambiguous('周云')
  assert.match(await run('#1008/周云'), /107 周云/)
  await run('经营统计', ['分组','按客户'])
  await ambiguous('周云/查订单')
  assert.match(await run('#107/查订单'), /UID:107/)
  await run('客户管理', '#125/编辑')
  await run(['姓名','周小云'], '保存')
  assert.doesNotMatch(snapshot.markdown, /同名/)
  assert.match(await run(['姓名、城市或 ID','周云'], '周云/开单'), /周云 \(#107\)/)
})

test('首页只列出功能，每个菜单编号可进入对应页面，返回或重置后回到根目录', async () => {
  const { run, snapshot, session } = setup()
  const paths = ['/orders','/orders/new','/customers','/stats','/users']
  assert.equal(snapshot.page.kind, 'menu')
  assert.match(snapshot.markdown, /^# 功能菜单/)
  assert.doesNotMatch(snapshot.markdown, /张三|#1001|分页|筛选与操作/)
  const controls = visibleControls(snapshot.page)
  assert.equal(controls.length, paths.length)
  for (const [index, c] of controls.entries()) {
    assert(snapshot.markdown.includes('[' + c.label + '](click:' + c.ref + ') ' + paths[index]))
    const version = snapshot.version
    await run(c.ref)
    assert.equal(snapshot.page.path, paths[index])
    assert.equal((await session.execute('click(1)', version, '测试')).status, 409)
    await run('back')
    assert.equal(snapshot.page.path, '/')
  }
  await run('客户管理', '功能菜单', '订单查询')
  assert.equal(snapshot.page.path, '/orders')
  session.reset()
  assert.equal(snapshot.page.kind, 'menu')
  assert.equal((await session.execute('open("/")', snapshot.version, '测试')).status, 200)
})

test('从菜单跨页查单，弹窗中只读目录不暴露错误编号或绕过弹窗', async () => {
  const { session, snapshot, run } = setup()
  const { menuMarkdown } = await import('../examples/commerce/routes')
  const directory = () => menuMarkdown(snapshot.page, snapshot.version)
  assert.equal(directory(), snapshot.markdown)
  await run('客户管理','张三/订单')
  assert.match(snapshot.markdown, /UID:101/)
  assert.match(directory(), /open\("\/stats"\)/)
  assert.doesNotMatch(directory(), /\((?:click|submit):\d+\)/)
  await run('新增订单', '选择商品')
  assert.match(directory(), /先处理当前表单或弹窗/)
  assert.doesNotMatch(directory(), /open\(|\((?:click|submit):\d+\)/)
  assert.equal((await session.execute('open("/")', snapshot.version, '测试')).status, 400)
  assert.equal(snapshot.page.title, '选择商品')
  await run('back','back','功能菜单')
  assert.equal(snapshot.page.path, '/')
})
