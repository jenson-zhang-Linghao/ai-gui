import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSession } from 'ai-gui/server'
import { tasks } from '../examples/tasks/app'
import { createAgent } from '../examples/tasks/server'
import { call, config, operate, scripted } from './pi-stream'

test('待办 Agent 读取客户端 Markdown，新增、安排日期并完成任务', async () => {
  const session = createSession(tasks)
  const { snapshot } = session
  const agent = createAgent(session, () => {}, config, scripted([
    operate('待办事项'),
    operate(['任务内容', '准备项目周报'], '添加'),
    operate('任务安排'),
    call('operate', { do: [['#4/计划日期', '2028-02-29'], '#4/完成', '已完成'], done: true }),
  ], 10))
  const pages = new Map<number, string>()
  await agent.run('添加准备项目周报，安排到 2028-02-29，完成并打开已完成列表', async (version, base) => {
    assert.equal(version, snapshot.version)
    pages.set(version, tasks.manifest.markdown(snapshot.page, version))
    return tasks.manifest.markdown(snapshot.page, version, base === undefined ? undefined : pages.get(base))
  })
  assert.equal(agent.status.outcome, 'executed', snapshot.entries.at(-1)?.message)
  assert.equal(agent.status.calls, 4)
  assert.equal(agent.status.tokens, 40)
  assert.equal(agent.status.running, false)
  assert.match(agent.status.rounds[1].markdown, /添加（暂不可用 · 请填写任务内容）/)
  assert.match(agent.status.rounds[3].markdown, /计划日期.*YYYY-MM-DD/)
  assert.equal(snapshot.page.path, '/done')
  assert.match(snapshot.markdown, /准备项目周报.*#4.*2028-02-29/)
  assert.ok(!JSON.stringify(snapshot).includes(config.apiKey))
})

test('待办未配置模型时不发起模型请求，仍然可以手动操作', async () => {
  const session = createSession(tasks)
  const agent = createAgent(session, () => {}, { ...config, apiKey: '' }, scripted([]))
  await agent.run('完成任务')
  assert.equal(agent.status.ready, false)
  assert.equal(agent.status.calls, 0)
  assert.equal((await session.execute('open("/tasks")', 1, '控制台')).status, 200)
  assert.match(session.snapshot.markdown, /整理会议记录/)
})
