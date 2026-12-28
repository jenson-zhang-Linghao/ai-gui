import { definePage } from '@linghao-ai/ai-gui'
import type { User } from './users.page'
import { money, orderAmounts, statuses, type Order } from './order-data'

export const initialStats = () => ({ query: '按状态', status: '全部', page: 1 })

export function statsPage(orders: Order[], users: User[]) {
  const reset = () => ({ state: initialStats(), message: '已打开经营统计' })
  return definePage<ReturnType<typeof initialStats>>({
    path: '/stats', title: '经营统计', initialState: initialStats, onOpen: reset, onBack: reset,
    render(state, { Table, Select, Button }) {
      const groupByUser = state.query === '按客户'
      const groups = new Map<number, { id: number; name: string; count: number; amount: number; paid: number }>()
      let valid = 0, total = 0, paid = 0
      for (const o of orders) {
        if (state.status !== '全部' && state.status !== o.status) continue
        const id = groupByUser ? o.userId : statuses.indexOf(o.status) + 1
        const name = groupByUser ? users.find(u => u.id === id)!.name : o.status
        const row = groups.get(id) ?? { id, name, count: 0, amount: 0, paid: 0 }
        row.count++
        const amounts = orderAmounts(o)
        valid += Number(amounts.valid)
        total += amounts.due
        paid += amounts.paid
        row.amount += amounts.due
        row.paid += amounts.paid
        groups.set(id, row)
      }
      const data = Array.from(groups.values()).sort((a, b) => groupByUser ? b.amount - a.amount || a.id - b.id : a.id - b.id)
      return Table({
        title: '订单分布 · 金额不含已取消',
        batchHint: '提交 group 后可点击对应行的查订单链接，订单列表自动带筛选',
        summary: [
          { label: '有效订单', value: valid + ' 笔' }, { label: '已收款', value: money(paid) },
          { label: '待收款', value: money(total - paid) },
        ],
        toolbar: [
          Select('分组', state.query, ['按状态', '按客户'], query => ({ state: { ...state, query, page: 1 }, message: query + '统计' }), { name: 'group' }),
          Select('状态', state.status, ['全部', ...statuses], status => ({ state: { ...state, status, page: 1 }, message: '统计 · ' + status }), { name: 'status' }),
        ],
        data,
        columns: [
          { label: groupByUser ? '客户' : '状态', heading: groupByUser ? 'ID 姓名' : '状态', cell: r => groupByUser ? { kind: 'profile', name: r.name, id: r.id } : r.name },
          { label: '笔数', cell: r => String(r.count) },
          { label: '应付金额', cell: r => money(r.amount) },
          { label: '已收款', cell: r => money(r.paid) },
        ],
        actions: r => [Button('查订单', () => ({
          state, navigate: { path: '/orders', params: { userId: groupByUser ? r.id : undefined, status: groupByUser ? state.status : r.name } },
          message: '查看' + r.name + '的订单明细',
        }))],
        page: state.page, pageSize: 6, onPage: page => ({ state: { ...state, page }, message: '第 ' + page + ' 页' }),
      })
    },
  })
}
