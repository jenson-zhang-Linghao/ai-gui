import { definePage, type Control } from '@linghao-ai/mdui'
import { nameIssue, validateName, type User } from './users.page'
import { money, aggregate, type Order } from './order-data'

export type CustomerRow = {
  id: number; name: string; level: string; city: string; count: number; due: string; actions: Control[]
}

function cityIssue(input = '') {
  const city = input.trim()
  if (city && !/^[\p{L} ·-]{1,16}$/u.test(city)) return '城市最多 16 个字，仅支持文字、空格、· 和 -'
}

const levels = ['普通', '银卡', '金卡']
export const initialCustomers = () => ({ query: '', status: '全部', page: 1, dialog: undefined as User | undefined })
type State = ReturnType<typeof initialCustomers> & { users: User[] }

export function customersPage(orders: Order[]) {
  const home = (users: User[]) => ({ ...initialCustomers(), users })
  return definePage<State>({
    path: '/customers', title: '客户管理',
    initialState: () => home([]),
    onOpen: state => ({ state: home(state.users), message: '已打开客户管理' }),
    onBack: state => ({ state: { ...state, dialog: undefined }, message: '已返回客户列表' }),
    render(state, { Input, Select, Button, List, Dialog }) {
      const change = (patch: Partial<State>, message: string) => ({ state: { ...state, ...patch }, message })
      const edit = (dialog: User) => change({ dialog }, dialog.id ? '编辑客户 ' + dialog.name : '新增客户')
      const draft = state.dialog
      if (draft) return Dialog({
        kind: 'form', target: draft.id, title: draft.id ? '编辑客户' : '新增客户',
        description: draft.id ? '客户 #' + draft.id + ' · 姓名与用户管理同步' : '保存后同步创建访客账号',
        fields: [
          Input('姓名', draft.name, name => edit({ ...draft, name }), { name: 'name', required: true }),
          Input('城市', draft.city ?? '', city => edit({ ...draft, city }), { name: 'city' }),
          Select('等级', draft.level ?? '普通', levels, level => edit({ ...draft, level }), { name: 'level' }),
        ],
        submit: Button('保存', () => {
          const name = validateName(draft.name)
          const city = draft.city?.trim() ?? ''
          const issue = cityIssue(city)
          if (issue) throw Error(issue)
          const id = draft.id || Math.max(0, ...state.users.map(u => u.id)) + 1
          const saved = { ...draft, id, name, city }
          const users = draft.id ? state.users.map(u => u.id === id ? saved : u) : [saved, ...state.users]
          return { state: home(users), message: (draft.id ? '已更新客户 ' : '已新增客户 ') + name + ' (#' + id + ')' }
        }, { id: 'customer.save', batchBoundary: true, disabled: nameIssue(draft.name) ?? cityIssue(draft.city) }),
        cancel: Button('取消', () => change({ dialog: undefined }, draft.id ? '已取消编辑，未修改客户' : '已取消新增，未保存客户')),
      })

      const q = state.query.trim().toLowerCase()
      const customers = state.users.filter(u =>
        (state.status === '全部' || (u.level ?? '普通') === state.status) &&
        (q.startsWith('#') ? '#' + u.id === q : [u.name, u.city ?? '', String(u.id)].some(v => v.toLowerCase().includes(q))))
      return List({
        title: '客户列表',
        batchHint: '点击客户所在行的订单或开单链接。新增或编辑时一次提交姓名、城市和等级。',
        toolbar: [
          Input('姓名、城市或 ID', state.query, query => change({ query, page: 1 }, '已搜索 ' + query), { name: 'query' }),
          Select('等级', state.status, ['全部', ...levels], status => change({ status, page: 1 }, '客户等级 · ' + status), { name: 'level' }),
          Button('新增客户', () => edit({ id: 0, name: '', role: '访客', status: '正常', level: '普通' })),
        ],
        data: customers,
        fields: { name: '客户', level: '等级', city: '城市', count: '有效订单', due: '应付总额' }, profile: 'name',
        row(user): CustomerRow {
          const { id, name } = user
          const valid = aggregate(orders.filter(o => o.userId === id))
          const actions = [
            Button('编辑', () => edit(user), { id: 'customer.edit' }),
            Button('订单', () => ({ state, navigate: { path: '/orders', params: { userId: user.id } }, message: '查询 ' + user.name + ' 的订单' })),
            Button('开单', () => ({ state, navigate: { path: '/orders/new', params: { userId: user.id } }, message: '为 ' + user.name + ' 开单' })),
          ]
          return { id, name, level: user.level ?? '普通', city: user.city ?? '', count: valid.count, due: money(valid.due), actions }
        },
        page: state.page, pageSize: 6, onPage: page => change({ page }, '已转到第 ' + page + ' 页'),
      })
    },
  })
}
