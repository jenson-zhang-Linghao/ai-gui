import { createMiddleware } from 'ai-gui/server'
import { createAgent as createPiAgent } from '../shared/adapters/pi-agent'
import { tasks } from './app'

const policy = '待办事项页面可添加和完成任务，任务安排页面可设置或清空计划日期，已完成页面可恢复任务。操作具体任务请使用当前页面中的 #行ID/操作名。同名任务无法区分时先询问用户。'

type PiOptions = Parameters<typeof createPiAgent>
export function createAgent(session: PiOptions[0], publish: PiOptions[1], config?: PiOptions[2], stream?: PiOptions[3]) {
  return createPiAgent(session, publish, config, stream, policy)
}

export const middleware = () => createMiddleware(tasks, { agent: createAgent })
