import { defineApp, mapPage, type Destination, type Page, type PageInstance, type Control } from '@linghao-ai/ai-gui'
import { manifest, type Path } from './routes'
import usersPage from './pages/users.page'
import { initialOrders, ordersPage, parentOrderState } from './pages/orders.page'
import { emptyShipping } from './pages/order-data'
import { customersPage, initialCustomers } from './pages/customers.page'
import { statsPage, initialStats } from './pages/stats.page'

function initialState() {
  return { users: usersPage.initialState(), orders: initialOrders(), customers: initialCustomers(), stats: initialStats() }
}
type State = ReturnType<typeof initialState>
type Filters = { page: number; query: string; status: string }

function capture(state: State, path: Path): Filters {
  const { page, query, status } = path === '/users' ? state.users : path === '/customers' ? state.customers :
    path === '/stats' ? state.stats : state.orders
  return { page, query, status }
}

function enter(state: State, to: Destination, restore?: Filters): State {
  const userId = typeof to.params?.userId === 'number' ? to.params.userId : undefined
  const filters = {
    query: restore?.query ?? (userId ? (to.path === '/orders' ? 'UID:' : '#') + userId : to.path === '/stats' ? '按状态' : ''),
    status: restore?.status ?? String(to.params?.status ?? '全部'), page: restore?.page ?? 1, dialog: undefined,
  }
  const orders = { ...state.orders, dialog: undefined }
  switch (to.path) {
    case '/orders/new':
      return { ...state, orders: { ...orders, dialog: { kind: 'editor', draft: {
        userId, items: [], coupon: 0, shipping: emptyShipping(), note: '',
      } } } }
    case '/orders': return { ...state, orders: { ...orders, ...filters } }
    case '/users': return { ...state, orders, users: { ...state.users, ...filters } }
    case '/customers': return { ...state, orders, customers: filters }
    case '/stats': return { ...state, orders, stats: filters }
    default: return { ...state, orders }
  }
}

function orderView(data: State, standalone: boolean): PageInstance<State> {
  const definition = ordersPage(data.users.users)
  const view = definition.describe(data.orders)
  const dialog = data.orders.dialog
  const draft = standalone && dialog?.kind === 'editor' && !dialog.overlay ? dialog.draft : undefined
  const transient = !!draft && !draft.userId && !draft.items.length && !draft.note && draft.shipping.method === '门店自提'
  if (dialog && 'submit' in view.page) {
    const parent = parentOrderState(data.orders)
    view.page.presentation = standalone && !parent.dialog ? 'page' : 'modal'
    if (!standalone || parent.dialog) {
      const background = definition.describe(parent).page
      if (standalone) background.path = '/orders/new'
      if ('submit' in background)
        background.presentation = standalone ? 'page' : 'modal'
      view.page.background = background
    }
  }
  return {
    page: view.page, transient,
    async apply(cmd) {
      const result = await view.apply(cmd)
      const state = { ...data, orders: result.state }
      if (standalone && !result.state.dialog) {
        if (result.state.orders === data.orders.orders) return { state, message: result.message, back: true }
        return { state, message: result.message, navigate: { path: '/orders', replace: true } }
      }
      return { ...result, state }
    },
  }
}

// Resolve name collisions against the complete directory before pagination.
function checkNames(page: Page, state: State) {
  const seen = new Set<string>()
  const duplicates = new Set<string>()
  for (const { name } of state.users.users) {
    if (seen.has(name)) duplicates.add(name)
    seen.add(name)
  }
  if (!duplicates.size) return
  const ambiguous = new Set<string>()
  function mark(name: string, controls: Control[]) {
    if (!duplicates.has(name)) return
    ambiguous.add(name)
    for (const control of controls) control.requiresRowId = true
  }
  if (page.kind === 'list') {
    for (const row of page.rows) for (const cell of row.cells) {
      if (typeof cell === 'string') continue
      if (cell.kind === 'profile') mark(cell.name, row.actions)
      if (cell.kind === 'stack' && cell.link) mark(cell.link.label, [cell.link])
    }
  } else if ('submit' in page) {
    for (const row of page.rows ?? []) {
      if (row.rowId && row.aliases) mark(row.aliases[0], row.controls ?? [])
    }
  }
  if (ambiguous.size) {
    const hint = [...ambiguous].join('、') + ' 有同名用户，请核对行 ID 后选择对应的链接，无法确定时先询问。'
    page.batchHint = [page.batchHint, hint].filter(Boolean).join(' ')
  }
}

export const commerce = defineApp({
  manifest, initialState, capture, enter, decorate: checkNames,
  pages: {
    '/users': data => mapPage(usersPage.describe(data.users), users => ({ ...data, users })),
    '/customers': data => mapPage(
      customersPage(data.orders.orders).describe({ ...data.customers, users: data.users.users }),
      ({ users, ...customers }) => ({ ...data, customers, users: { ...data.users, users } }),
    ),
    '/stats': data => mapPage(statsPage(data.orders.orders, data.users.users).describe(data.stats), stats => ({ ...data, stats })),
    '/orders': data => orderView(data, false),
    '/orders/new': data => orderView(data, true),
  },
})
