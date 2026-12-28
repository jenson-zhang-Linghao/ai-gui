import { createHtmlRenderer, createHuman } from '@linghao-ai/ai-gui/ssr'
import { PlannedDate } from './date-picker'
import { createMiddleware } from '../../packages/ai-gui/dist/server.js'
import { tasks } from './app'

const html = createHtmlRenderer(createHuman({ fields: { date: PlannedDate } }))
export const middleware = () => createMiddleware(tasks, {
  html,
})
