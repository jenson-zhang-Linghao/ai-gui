import { defineApp, definePage } from '@linghao-ai/ai-gui'
import { manifest } from './routes'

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
    render(state, { Table, Button, Input }) {
      const change = (values: Partial<State>, message: string) => ({ state: { ...state, ...values }, message })
      return Table({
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
        columns: [
          { label: '任务', cell: item => item.title },
          { label: '编号', cell: item => '#' + item.id },
          { label: '计划日期', cell: item => state.dates[item.id] || '—' },
        ],
        actions: item => [Button(done ? '恢复' : '完成', () => change({
          items: state.items.map(entry => entry.id === item.id ? { ...entry, done: !done } : entry),
        }, (done ? '已恢复' : '已完成') + '任务 #' + item.id))],
      })
    },
  }).describe
}

const plan = definePage<State>({
  path: '/plan', title: manifest.routes['/plan'], initialState,
  onOpen: state => ({ state, message: '打开任务安排' }),
  onBack: state => ({ state, message: '返回' }),
  render(state, { Page, Section, Row, Text, Badge, Field, Action }) {
    const pending = state.items.filter(item => !item.done)
    const scheduled = pending.filter(item => state.dates[item.id]).length
    return Page({
      title: manifest.routes['/plan'],
      children: [
        Section({ title: '安排进度', children: [
          Row({ children: [Badge('已安排 ' + scheduled, 'green'), Badge('待安排 ' + (pending.length - scheduled), 'orange')] }),
          Text('完成任务后，计划日期会保留在已完成列表中。'),
        ] }),
        Section({ title: '待办事项', children: pending.length ? pending.map(item => Row({
          rowId: item.id, title: item.title,
          children: [
            Field({
              name: 'plannedDate', type: 'date', label: '计划日期', value: state.dates[item.id] ?? '',
              onChange: date => ({
                state: { ...state, dates: { ...state.dates, [item.id]: date } },
                message: (date ? '已安排' : '已清除日期') + ' #' + item.id,
              }),
            }),
            Action({
              name: 'complete', label: '完成',
              onExecute: () => ({
                state: { ...state, items: state.items.map(entry => entry.id === item.id ? { ...entry, done: true } : entry) },
                message: '已完成任务 #' + item.id,
              }),
            }),
          ],
        })) : [Text('所有任务均已完成。')] }),
      ],
      batchHint: pending.length ? '按 plannedDate.任务ID 提交日期，格式为 YYYY-MM-DD。' : undefined,
    })
  },
})

export const tasks = defineApp({
  manifest, initialState,
  pages: { '/tasks': list('/tasks'), '/done': list('/done'), '/plan': plan.describe },
  capture: state => state.page,
  enter: (state, _to, page) => ({ ...state, page: page ?? 1 }),
})
