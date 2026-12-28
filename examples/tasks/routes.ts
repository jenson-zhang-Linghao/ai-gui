import { defineRoutes } from '@linghao-ai/ai-gui'
import Plan from './generated/plan.ai.mdx.js'
import Tasks from './generated/tasks.ai.mdx.js'

export const manifest = defineRoutes({
  '/': { title: '任务中心' },
  '/tasks': { title: '待办事项', description: '新建任务或将待办标为完成', template: Tasks },
  '/done': { title: '已完成', description: '查看已完成的任务，或将任务移回待办' },
  '/plan': { title: '任务安排', description: '设置计划日期，跟进未完成的任务', template: Plan },
}, { aiFields: { date: ({ value }) => value || '未安排' } })
