import { createHtmlRenderer, createHuman } from '@linghao-ai/mdui/ssr'
import MenuHtml from './pages/menu.html'
import TasksHtml from './pages/tasks.html'
import DoneHtml from './pages/done.html'
import PlanHtml from './pages/plan.html'
import { PlannedDate } from './date-picker'
import { createMiddleware } from '../../packages/mdui/dist/server.js'
import { tasks } from './app'

const html = createHtmlRenderer(createHuman({
  menus: { '/': MenuHtml },
  lists: { '/tasks': TasksHtml, '/done': DoneHtml },
  trees: { '/plan': PlanHtml },
  fields: { date: PlannedDate },
}))
export const middleware = (basePath?: string) => createMiddleware(tasks, {
  basePath,
  html,
})
