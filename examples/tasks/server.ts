import { createHtmlRenderer, createHuman } from '@linghao-ai/mdui/ssr'
import { PlannedDate } from './date-picker'
import { createMiddleware } from '../../packages/mdui/dist/server.js'
import { tasks } from './app'

const html = createHtmlRenderer(createHuman({ fields: { date: PlannedDate } }))
export const middleware = () => createMiddleware(tasks, {
  html,
})
