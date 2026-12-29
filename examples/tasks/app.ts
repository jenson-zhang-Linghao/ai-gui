import { defineApp, definePage, type Control } from '@linghao-ai/mdui'
import { manifest } from './routes'

export type TaskRow = { id: number; title: string; date: string; actions: Control[] }

function initialState() {
  return {
    draft: '', page: 1, nextId: 4, dates: {} as Record<number, string>,
    items: [
      { id: 1, title: '整理会议记录', done: false },
      { id: 2, title: '核对下周日程', done: false },
      { id: 3, title: '发布本周简报', done: true },
    ],
  }
}

type State = ReturnType<typeof initialState>
function list(path: '/tasks' | '/done') {
  const done = path === '/done'
  const title = manifest.routes[path]
  return definePage<State>({
    path, title, initialState,
    onOpen: state => ({ state: { ...state, page: 1 }, message: '打开' + title }),
    onBack: state => ({ state, message: '返回' }),
    render(state, { List, Button, Input }) {
      const change = (values: Partial<State>, message: string) => ({ state: { ...state, ...values }, message })
      return List({
        title, page: state.page, pageSize: 6, onPage: page => change({ page }, '已翻页'),
        toolbar: done ? [] : [
          Input('任务内容', state.draft, draft => change({ draft }, '已更新草稿'), { name: 'title', required: true }),
          Button('添加', () => {
            const title = state.draft.trim()
            if (!title) throw Error('请填写任务内容')
            const item = { id: state.nextId, title, done: false }
            return change({ items: [item, ...state.items], page: 1, nextId: item.id + 1, draft: '' }, '已添加任务 #' + item.id)
          }, { id: 'task.add', batchBoundary: true, disabled: !state.draft.trim() && '请填写任务内容' }),
        ],
        data: state.items.filter(item => item.done === done),
        fields: { title: '任务', id: '编号', date: '计划日期' },
        row(item): TaskRow {
          const actions = [Button(done ? '恢复' : '完成', () => change({
            items: state.items.map(entry => entry.id === item.id ? { ...entry, done: !done } : entry),
          }, (done ? '已恢复' : '已完成') + '任务 #' + item.id))]
          return { id: item.id, title: item.title, date: state.dates[item.id] ?? '', actions }
        },
      })
    },
  }).describe
}

export type PlanData = {
  scheduled: number
  unscheduled: number
  children: { rowId: number; title: string; children: [Control, Control] }[]
}

const plan = definePage<State>({
  path: '/plan', title: manifest.routes['/plan'], initialState,
  onOpen: state => ({ state, message: '打开任务安排' }),
  onBack: state => ({ state, message: '返回' }),
  render(state, { Page, Row, Field, Action }) {
    const pending = state.items.filter(item => !item.done)
    const scheduled = pending.filter(item => state.dates[item.id]).length
    const rows = pending.map(({ id, title }) => {
      const date = Field({
        name: 'plannedDate', type: 'date', label: '计划日期', value: state.dates[id] ?? '',
        onChange: value => ({
          state: { ...state, dates: { ...state.dates, [id]: value } },
          message: (value ? '已安排' : '已清除日期') + ' #' + id,
        }),
      })
      const complete = Action({
        name: 'complete', label: '完成',
        onExecute: () => ({
          state: { ...state, items: state.items.map(entry => entry.id === id ? { ...entry, done: true } : entry) },
          message: '已完成任务 #' + id,
        }),
      })
      return Row({ rowId: id, title, children: [date, complete] })
    })
    return {
      ...Page({
        title: manifest.routes['/plan'], children: rows,
        batchHint: pending.length ? '按 plannedDate.任务ID 提交日期，格式为 YYYY-MM-DD。' : undefined,
      }),
      scheduled, unscheduled: pending.length - scheduled,
    }
  },
})

export const tasks = defineApp({
  manifest, initialState,
  pages: { '/tasks': list('/tasks'), '/done': list('/done'), '/plan': plan.describe },
  capture: state => state.page,
  enter: (state, _to, page) => ({ ...state, page: page ?? 1 }),
})
