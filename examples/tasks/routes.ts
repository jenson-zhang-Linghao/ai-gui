import { defineRoutes } from '@linghao-ai/mdui'
import Menu from './generated/menu.mdl.mdx.js'
import Done from './generated/done.mdl.mdx.js'
import Plan from './generated/plan.mdl.mdx.js'
import Tasks from './generated/tasks.mdl.mdx.js'

export const manifest = defineRoutes({
  '/': { title: '任务中心', template: Menu },
  '/tasks': { title: '待办事项', description: '新建任务或将待办标为完成', template: Tasks },
  '/done': { title: '已完成', template: Done, description: '查看已完成的任务，或将任务移回待办' },
  '/plan': { title: '任务安排', description: '设置计划日期，跟进未完成的任务', template: Plan },
}, { aiFields: { date: ({ value }) => value || '未安排' } })
