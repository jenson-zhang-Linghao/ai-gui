import { agentFor } from './agent-fixture'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from '@linghao-ai/ai-gui/server'
import { tasks } from '../examples/tasks/app'
import { call, config, click, scripted } from './pi-stream'

test('待办 Agent 读取服务端 Markdown，新增、安排日期并完成任务', async () => {
  const session = createSession(tasks)
  const { snapshot } = session
  const agent = await agentFor(session, config, scripted([
    click('待办事项'),
    call('submit', { action: 2, fields: { title: '准备项目周报' } }),
    click('任务安排'),
    call('submit', { fields: { 'plannedDate.4': '2028-02-29' } }),
    click('#4/完成'), click('已完成', true),
  ], 10), true)
  await agent.run('添加准备项目周报，安排到 2028-02-29，完成并打开已完成列表')
  assert.equal(agent.status.outcome, 'executed', snapshot.entries.at(-1)?.message)
  assert.equal(agent.status.calls, 6)
  assert.equal(agent.status.tokens, 60)
  assert.equal(agent.status.running, false)
  assert.match(agent.status.rounds[1].markdown, /添加\]\(submit:2\)（暂不可用 · 请填写任务内容）/)
  assert.match(agent.status.rounds[3].markdown, /计划日期.*YYYY-MM-DD/)
  assert.equal(snapshot.page.path, '/done')
  assert.match(snapshot.markdown, /准备项目周报.*#4.*2028-02-29/)
  assert.ok(!JSON.stringify(snapshot).includes(config.apiKey))
})

test('待办未配置模型时不发起模型请求，仍然可以手动操作', async () => {
  const session = createSession(tasks)
  const agent = await agentFor(session, { ...config, apiKey: '' }, scripted([]), true)
  await agent.run('完成任务')
  assert.equal(agent.status.ready, false)
  assert.equal(agent.status.calls, 0)
  assert.equal((await session.execute('open("/tasks")', 1, '控制台')).status, 200)
  assert.match(session.snapshot.markdown, /整理会议记录/)
})
