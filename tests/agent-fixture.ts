import { after } from 'node:test'
import { createMiddleware, type AppSession } from '@linghao-ai/ai-gui/server'
import { commerce } from '../examples/commerce/app'
import { tasks } from '../examples/tasks/app'
import { createAgent } from '../examples/shared/adapters/pi-agent'
import { listen } from '../examples/shared/fixture-server'

type Pi = Parameters<typeof createAgent>
export async function agentFor(session: AppSession, config: Pi[2], stream: Pi[3], todo = false) {
  const api = await listen(todo ? createMiddleware(tasks, {}, session) : createMiddleware(commerce, {}, session))
  after(api.close)
  const agent = createAgent(api.origin, { note: session.note }, config, stream)
  return agent
}
