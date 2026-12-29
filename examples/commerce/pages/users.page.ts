import { definePage, type Control } from '@linghao-ai/mdui'

export type UserRow = Pick<User, 'id' | 'name' | 'role' | 'status'> & { actions: Control[] }

const roles = ['管理员', '编辑员', '访客']
const statuses = ['全部', '正常', '禁用']
const pageSize = 6

export type User = { id: number; name: string; role: string; status: string; city?: string; level?: string }
type State = {
  users: User[]
  query: string
  status: string
  page: number
  dialog?: { kind: 'form' | 'confirm'; user: User }
}

const home = (users: User[]): State => ({ users, query: '', status: '全部', page: 1 })

function initialState() {
  const names = '张三 李四 王五 赵六 陈晨 林晓 周云 徐明 杨雪 黄安 吴迪 孙悦 胡斌 郑宇 冯宁 马可 韩梅 沈星 宋阳 顾然 许言 唐心 何川 陆遥'
  return home(names.split(' ').map((name, i) => ({
    id: i + 101, name, city: ['上海', '杭州', '北京', '深圳'][i % 4], level: ['金卡', '银卡', '普通'][i % 3],
    role: roles[[0, 1, 2, 1, 0, 2][i % 6]],
    status: [2, 5, 8, 16, 20].includes(i) ? '禁用' : '正常',
  })))
}

function filtered(state: State) {
  const query = state.query.trim().toLowerCase()
  return state.users.filter(u =>
    (state.status === '全部' || u.status === state.status) &&
    (query.startsWith('#') ? query === '#' + u.id : u.name.toLowerCase().includes(query) || String(u.id).includes(query)))
}

function close(state: State) {
  const pages = Math.ceil(filtered(state).length / pageSize)
  return { ...state, dialog: undefined, page: Math.max(1, Math.min(state.page, pages)) }
}

export function nameIssue(input: string) {
  const name = input.trim()
  if (!name) return '请填写姓名'
  if (!/^[\p{L}\p{N} ·.-]{1,20}$/u.test(name)) return '姓名须为 1 至 20 个字，可含字母、数字、空格、·、. 或 -'
}

export function validateName(input: string) {
  const issue = nameIssue(input)
  if (issue) throw Error(issue)
  return input.trim()
}

function save(state: State, user: User) {
  const name = validateName(user.name)
  const saved = { ...user, name, id: user.id || Math.max(0, ...state.users.map(u => u.id)) + 1 }
  const next = user.id
    ? close({ ...state, users: state.users.map(u => u.id === user.id ? saved : u) })
    : home([saved, ...state.users])
  return { state: next, message: (user.id ? '已更新 ' : '已新增 ') + name + ' (#' + saved.id + ')' }
}

const verb = (user: User) => user.status === '正常' ? '禁用' : '启用'

export default definePage<State>({
  path: '/users',
  title: '用户管理',
  initialState,
  onOpen: state => ({ state: home(state.users), message: '已打开用户管理页面' }),
  onBack: state => ({ state: state.dialog ? close(state) : home(state.users), message: '已返回用户列表' }),

  render(state, { Input, Select, Button, Dialog, List }) {
    function change(patch: Partial<State>, message: string) {
      return { state: { ...state, ...patch }, message }
    }
    const cancel = () => ({ state: close(state), message: '已返回用户列表' })
    const edit = (user: User) => change({ dialog: { kind: 'form', user } },
      user.id ? '正在编辑 ' + user.name : '已打开新增用户表单')

    if (state.dialog?.kind === 'form') {
      const { user } = state.dialog
      return Dialog({
        kind: 'form', target: user.id, title: user.id ? '编辑用户' : '新增用户',
        description: user.id ? '用户 ID ' + user.id : '新用户默认启用',
        fields: [
          Input('姓名', user.name, name => edit({ ...user, name }), { name: 'name', required: true }),
          Select('角色', user.role, roles, role => edit({ ...user, role }), { name: 'role' }),
        ],
        submit: Button('保存', () => save(state, user), { id: 'user.save', batchBoundary: true, disabled: nameIssue(user.name) }),
        cancel: Button('取消', cancel),
      })
    }

    if (state.dialog?.kind === 'confirm') {
      const { user } = state.dialog
      const disable = user.status === '正常'
      return Dialog({
        kind: 'confirm', target: user.id, title: verb(user) + '用户', fields: [],
        description: user.name + '（ID ' + user.id + '）' + (disable ? '将无法登录系统。' : '将恢复登录权限。'),
        submit: Button('确认' + verb(user), () => {
          const users = state.users.map(u => u.id === user.id ? { ...u, status: disable ? '禁用' : '正常' } : u)
          return { state: close({ ...state, users }), message: user.name + ' 已' + verb(user) }
        }, { id: disable ? 'user.confirmDisable' : 'user.confirmEnable', danger: disable }),
        cancel: Button('取消', cancel),
      })
    }

    return List({
      title: '用户列表',
      toolbar: [
        Input('搜索姓名或 ID', state.query, query => change({ query, page: 1 }, query ? '已搜索 ' + query : '已清空搜索'), { name: 'query' }),
        Select('状态', state.status, statuses, status => change({ status, page: 1 }, '筛选状态 · ' + status), { name: 'status' }),
        Button('新增用户', () => edit({ id: 0, name: '', role: '访客', status: '正常' }), { id: 'user.create' }),
      ],
      data: filtered(state),
      fields: { name: '用户', role: '角色', status: '状态' }, profile: 'name',
      row(user): UserRow {
        const { id, name, role, status } = user
        const actions = [
          Button('编辑', () => edit(user), { id: 'user.edit' }),
          Button(verb(user), () => change({ dialog: { kind: 'confirm', user } },
            '请确认是否' + verb(user) + ' ' + user.name), { id: user.status === '正常' ? 'user.disable' : 'user.enable' }),
          Button('订单', () => ({
            state, navigate: { path: '/orders', params: { userId: user.id } },
            message: '已打开 ' + user.name + '（ID ' + user.id + '）的订单',
          }), { id: 'user.orders' }),
        ]
        return { id, name, role, status, actions }
      },
      page: state.page, pageSize,
      onPage: page => change({ page }, '已转到第 ' + page + ' 页'),
    })
  },
})
