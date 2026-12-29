import { definePage } from '@linghao-ai/mdui'
import type { Control, ModalRow } from '@linghao-ai/mdui'
import type { User } from './users.page'
import {
  aggregate, available, coupons, emptyShipping, home, initialOrders, methods, money, products, statuses,
  totals, transitions, updateItems, draftIssue, shippingIssue, validateDraft,
  type Basket, type Draft, type Order, type Overlay, type State,
} from './order-data'

export { initialOrders }

export type OrderRow = {
  id: number
  sku: number
  product: string
  kinds: number
  count: number
  customer: Control
  amount: string
  status: Order['status']
  actions: Control[]
}

const customerLabel = (u: User) => u.name + ' (#' + u.id + ')'
const formTitle = (draft: Draft) => draft.id ? '编辑订单 #' + draft.id : '新增订单'

function orderBatchHint(openEditor: boolean, needsCustomer: boolean) {
  return (openEditor ? '新增订单后，' : '') + (needsCustomer ? '先选择客户并确认，' : '') +
    '打开选择商品，按 quantity.商品编号 一次提交数量和确认选择。可选优惠券，默认自提，最后核对订单。'
}

function summary(basket: Basket): ModalRow[] {
  const { subtotal, discount, freight, due } = totals(basket)
  return [
    { style: 'summary', title: '商品 ' + money(subtotal), detail: '优惠 −' + money(discount) + ' · 运费 ' + money(freight) },
    { style: 'total', title: '应付合计', detail: money(due) },
  ]
}

function receipt(draft: Draft): ModalRow[] {
  const s = draft.shipping
  return [
    ...draft.items.map(({ sku, count }) => ({
      title: products[sku].name + ' × ' + count, detail: money(products[sku].price * count),
    })),
    { title: '配送', detail: s.method === '门店自提' ? s.method : [s.method, s.recipient, s.phone, s.address].join(' · ') },
    { title: '优惠券', detail: coupons[draft.coupon].name },
    ...(draft.note ? [{ title: '备注', detail: draft.note }] : []),
    ...summary(draft),
  ]
}

// Closing a nested modal discards only that modal's unconfirmed changes.
export function parentOrderState(state: State): State {
  const d = state.dialog
  if (d?.kind === 'editor' && d.overlay) return { ...state, dialog: { ...d, overlay: undefined } }
  if (d?.kind === 'confirm' && d.payment) return { ...state, dialog: { kind: 'detail', order: d.order } }
  return { ...state, dialog: undefined }
}

export function ordersPage(customers: readonly User[]) {
  function customer(id: number) {
    const user = customers.find(u => u.id === id)
    if (!user) throw Error('找不到对应用户')
    return user
  }
  function matches(state: State) {
    const q = state.query.trim().toLowerCase()
    return state.orders.filter(o => {
      if (state.status !== '全部' && o.status !== state.status) return false
      if (q.startsWith('uid:')) return q === 'uid:' + o.userId
      if (q.startsWith('#')) return q === '#' + o.id
      return [o.id, ...o.items.map(i => products[i.sku].name), customer(o.userId).name, o.userId]
        .some(v => String(v).toLowerCase().includes(q))
    })
  }
  const close = (state: State) => ({
    ...state, dialog: undefined, page: Math.min(state.page, Math.max(1, Math.ceil(matches(state).length / 6))),
  })
  const back = (state: State) => ({
    state: state.dialog ? parentOrderState(state) : home(state.orders), message: '已返回上一层',
  })
  return definePage<State>({
    path: '/orders', title: '订单查询', initialState: initialOrders,
    onOpen: state => ({ state: home(state.orders), message: '已打开订单查询页面' }),
    onBack: back,

    render(state, { Input, Quantity, Select, Button, Dialog, List }) {
      const change = (patch: Partial<State>, message: string) => ({ state: { ...state, ...patch }, message })
      const cancel = () => back(state)
      const visit = (user: User) => ({
        state: close(state), navigate: { path: '/users' as const, params: { userId: user.id } },
        message: '已打开用户 ' + customerLabel(user),
      })
      const edit = (draft: Draft, message: string, overlay?: Overlay) =>
        change({ dialog: { kind: 'editor', draft, overlay } }, message)

      const d = state.dialog
      if (d?.kind === 'editor') {
        const { draft, overlay: sub } = d
        const title = formTitle(draft)
        const name = draft.userId ? customerLabel(customer(draft.userId)) : '尚未选择'
        const stock = (sku: number) => available(state.orders, sku, draft.id)
        const open = (overlay: Overlay, message: string) => edit(draft, message, overlay)
        const patch = (values: Partial<Draft>, message: string) => {
          const updated = { ...draft, ...values }
          if (updated.coupon && !totals(updated).discount) {
            updated.coupon = 0
            message += '，未达门槛，已移除优惠券'
          }
          return edit(updated, message)
        }
        function picker(label: string, description: string, rows: ModalRow[], onSave: () => ReturnType<typeof edit>, disabled?: string) {
          return Dialog({
            kind: 'form', formName: 'selection', title: label, target: draft.id, parent: title, description, fields: [], rows,
            submit: Button('确认选择', onSave, { disabled }), cancel: Button('取消', cancel),
          })
        }
        if (sub?.kind === 'customers' || sub?.kind === 'products') {
          const goods = sub.kind === 'products'
          const q = sub.query.trim().toLowerCase()
          const rows: ModalRow[] = [{
            style: 'search', title: '', controls: [
              Input(goods ? '搜索商品或编号' : '搜索客户或 ID', sub.query, query => open({ ...sub, query, page: 1 }, '已筛选 ' + query), { name: 'query' }),
              Button('搜索', () => open({ ...sub, page: 1 }, '已筛选 ' + sub.query), { id: 'picker.search', submit: true }),
            ],
          }]
          const start = (sub.page - 1) * 5
          let total: number
          if (goods) {
            const results = products.map((p, sku) => ({ ...p, sku })).filter(p => (p.name + ' P' + (p.sku + 1)).toLowerCase().includes(q))
            total = results.length
            for (const p of results.slice(start, start + 5)) {
              const max = stock(p.sku)
              const count = sub.items.find(i => i.sku === p.sku)?.count ?? 0
              rows.push({
                style: 'item', rowId: p.sku + 1, title: p.name, aliases: ['P' + (p.sku + 1)], selected: count > 0,
                detail: 'P' + (p.sku + 1) + ' · ' + money(p.price) + (max ? ' · 库存 ' + max : ' · 售罄'),
                controls: [Quantity('数量', count, 0, max, n => open({ ...sub, items: updateItems(sub.items, p.sku, n) }, p.name + ' × ' + n), { name: 'quantity', disabled: !max && '已售罄' })],
              })
            }
          } else {
            const results = customers.filter(u => customerLabel(u).toLowerCase().includes(q))
            total = results.length
            for (const u of results.slice(start, start + 5)) rows.push({
              style: 'choice', title: customerLabel(u), rowId: u.id, aliases: [u.name], detail: u.role + ' · ' + u.status,
              selected: sub.userId === u.id,
              controls: [Button('选择', () => open({ ...sub, userId: u.id }, '已选 ' + customerLabel(u)))],
            })
          }
          if (!total) rows.push({ title: '没有匹配结果' })
          const pages = Math.ceil(total / 5)
          if (pages > 1) {
            const controls: Control[] = [
              Button('上一页', () => open({ ...sub, page: sub.page - 1 }, '已翻页'), { disabled: sub.page <= 1 && '已到首页' }),
              Button('下一页', () => open({ ...sub, page: sub.page + 1 }, '已翻页'), { disabled: sub.page >= pages && '已到末页' }),
            ]
            rows.push({ style: 'pager', title: '第 ' + sub.page + '/' + pages + ' 页 · 共 ' + total + ' 条', controls })
          }
          if (goods) {
            const count = sub.items.reduce((n, i) => n + i.count, 0)
            rows.push({ style: 'total', title: '已选 ' + sub.items.length + ' 种 / ' + count + ' 件',
              detail: money(totals({ ...draft, items: sub.items }).subtotal) })
            return picker('选择商品', '可多选，填写数量即可选中，设为 0 移除', rows,
              () => patch({ items: sub.items }, '已选 ' + count + ' 件商品'))
          }
          return picker('选择客户', '当前客户 · ' + (sub.userId ? customerLabel(customer(sub.userId)) : '未选'), rows, () => {
            if (!sub.userId) throw Error('请选择客户')
            return patch({ userId: sub.userId, shipping: sub.userId === draft.userId ? draft.shipping : emptyShipping() },
              '已选择 ' + customerLabel(customer(sub.userId)))
          }, sub.userId ? undefined : '请选择客户')
        }

        if (sub?.kind === 'coupon') {
          const subtotal = totals(draft).subtotal
          const rows: ModalRow[] = coupons.map((c, coupon) => ({
            style: 'choice', title: c.name, selected: sub.coupon === coupon,
            detail: subtotal < c.minimum ? '还差 ' + money(c.minimum - subtotal) : coupon ? '可减 ' + money(c.discount) : '按原价结算',
            controls: [Button('选择', () => open({ kind: 'coupon', coupon }, c.name), {
              disabled: subtotal < c.minimum && '未达使用门槛',
            })],
          }))
          return picker('选择优惠券', '商品小计 ' + money(subtotal) + ' · 每单限用一张', rows,
            () => patch({ coupon: sub.coupon }, coupons[sub.coupon].name))
        }

        if (sub?.kind === 'shipping') {
          const s = sub.shipping
          const update = (values: Partial<typeof s>) =>
            open({ kind: 'shipping', shipping: { ...s, ...values } }, '已更新配送草稿')
          const rows: ModalRow[] = methods.map((method, index) => ({
            title: method, style: 'choice', selected: method === s.method,
            detail: ['免费 · 到店取货', '¥12 · 商品满 ¥299 包邮', '¥20 · 加急配送'][index],
            controls: [Button('选择', () => update({ method }))],
          }))
          if (s.method !== '门店自提') rows.push(
            { style: 'field', title: '', controls: [Input('收货人', s.recipient, recipient => update({ recipient }), { name: 'recipient', required: true })] },
            { style: 'field', title: '', controls: [Input('模拟手机号', s.phone, phone => update({ phone }), { name: 'phone', required: true })] },
            { style: 'field', title: '', controls: [Input('收货地址', s.address, address => update({ address }), { name: 'address', required: true })] },
          )
          return picker('选择配送', '仅供演示，请勿输入真实联系方式', rows,
            () => patch({ shipping: s.method === '门店自提' ? emptyShipping() : s }, '配送 · ' + s.method), shippingIssue(s))
        }
        if (sub?.kind === 'review') {
          return Dialog({
            kind: 'confirm', title: '核对订单', target: draft.id, parent: title, description: name + (draft.id ? ' · 修改后仍待付款' : ' · 确认创建只生成待付款订单，不扣款'),
            fields: [], rows: receipt(draft),
            submit: Button(draft.id ? '确认修改' : '确认创建', () => {
              validateDraft(draft, state)
              const id = draft.id ?? Math.max(1000, ...state.orders.map(o => o.id)) + 1
              const saved: Order = { ...draft, id, userId: draft.userId!, status: '待付款' }
              const orders = draft.id ? state.orders.map(o => o.id === id ? saved : o) : [saved, ...state.orders]
              return { state: home(orders), message: (draft.id ? '已更新' : '已创建') + '订单 #' + id + ' · ' + money(totals(saved).due) }
            }), cancel: Button('返回编辑', cancel),
          })
        }

        const rows: ModalRow[] = [
          { title: '客户', detail: name, controls: [
            Button('选择客户', () => open({ kind: 'customers', userId: draft.userId, query: '', page: 1 }, '选择客户')),
          ] },
          { title: '商品明细', style: 'heading', detail: draft.items.length + ' 种', controls: [
            Button('选择商品', () => open({ kind: 'products', items: draft.items, query: '', page: 1 }, '选择商品')),
          ] },
        ]
        if (!draft.items.length) rows.push({ title: '暂未添加商品', style: 'summary' })
        for (const { sku, count } of draft.items) rows.push({
          style: 'item', rowId: sku + 1, title: products[sku].name, detail: money(products[sku].price) + ' / 件',
          controls: [
            Quantity('数量', count, 1, stock(sku), n => patch({ items: updateItems(draft.items, sku, n) }, products[sku].name + ' × ' + n), { name: 'quantity' }),
            Button('移除', () => patch({ items: updateItems(draft.items, sku, 0) }, '已移除' + products[sku].name)),
          ],
        })
        rows.push(
          { title: '配送', detail: draft.shipping.method, controls: [Button('选择配送', () =>
            open({ kind: 'shipping', shipping: draft.shipping }, '选择配送'))] },
          { title: '优惠券', detail: coupons[draft.coupon].name, controls: [Button('选择优惠券', () =>
            open({ kind: 'coupon', coupon: draft.coupon }, '选择优惠券'))] },
          { title: '', style: 'field', controls: [Input('备注', draft.note, note => patch({ note }, '已更新备注'), { name: 'note' })] },
          ...summary(draft),
        )
        return Dialog({
          kind: 'form', title, target: draft.id, description: '选择客户与商品后核对金额', fields: [], rows,
          batchHint: orderBatchHint(false, !draft.userId),
          submit: Button('核对订单', () => open({ kind: 'review' }, '请确认订单明细'), { disabled: draftIssue(draft, state) }),
          cancel: Button('取消', cancel),
        })
      }

      if (d) {
        const o = d.order
        const user = customer(o.userId)
        const description = customerLabel(user) + ' · ' + o.status
        if (d.kind === 'detail') {
          const rows = receipt(o)
          if (o.status === '待付款') rows.push({ title: '待付款操作', controls: [
            Button('编辑订单', () => edit(o, '编辑订单 #' + o.id)),
            Button('模拟付款', () => change({ dialog: { kind: 'confirm', payment: true, order: o } }, '请核对模拟付款')),
          ] })
          return Dialog({
            kind: 'detail', title: '订单详情 #' + o.id, target: o.id, description, fields: [], rows,
            submit: Button('查看用户', () => visit(user)), cancel: Button('返回列表', cancel),
          })
        }
        const transition = d.payment && o.status === '待付款'
          ? { action: '模拟付款', next: '待发货' as const } : transitions[o.status]
        if (!transition) throw Error('该订单无法继续变更')
        const { action, next } = transition
        return Dialog({
          kind: 'confirm', title: action + '订单 #' + o.id, target: o.id,
          parent: d.payment ? '订单详情' : undefined,
          description: description + ' → ' + next, fields: [], rows: receipt(o),
          submit: Button('确认' + action, () => {
            const orders = state.orders.map(item => item.id === o.id ? { ...item, status: next } : item)
            return { state: close({ ...state, orders }), message: '订单 #' + o.id + ' ' + next }
          }, next === '已取消'),
          cancel: Button(d.payment ? '返回详情' : '返回列表', cancel),
        })
      }

      const linked = customers.find(u => state.query.toLowerCase() === 'uid:' + u.id)
      const data = matches(state)
      const rollup = aggregate(data)
      const query = Input('订单号、商品或用户', state.query, value =>
        change({ query: value, page: 1 }, value ? '已搜索 ' + value : '已清空搜索'), { name: 'query' })
      const status = Select('状态', state.status, ['全部', ...statuses], value =>
        change({ status: value, page: 1 }, '订单状态 · ' + value), { name: 'status' })
      const create = Button('新增订单', () => ({
        state, navigate: { path: '/orders/new', params: { userId: linked?.id } }, message: '已打开新增订单表单',
      }))
      return List({
        title: linked ? customerLabel(linked) + ' 的订单' : '订单列表',
        toolbar: [query, status, create],
        batchHint: orderBatchHint(true, !linked),
        summary: state.query || state.status !== '全部' ? [
          { label: '有效订单', value: rollup.count + ' 笔' },
          { label: '应付总额', value: money(rollup.due) },
          { label: '已收款', value: money(rollup.paid) },
        ] : undefined,
        data,
        fields: { id: '单号', product: '商品', customer: '客户', amount: '应付', status: '状态' },
        row(order): OrderRow {
          const { id, items, status } = order
          const product = products[items[0].sku].name
          const user = customer(order.userId)
          const customerLink = Button(user.name, () => visit(user), { id: 'order.customer' })
          const amount = money(totals(order).due)
          const actions = [Button('详情', () => change({ dialog: { kind: 'detail', order } },
            '查看订单 #' + id), { id: 'order.details' })]
          const next = transitions[status]
          if (next) actions.push(Button(next.action, () =>
            change({ dialog: { kind: 'confirm', order } }, '请确认订单 #' + id + ' ' + next.action)))
          return {
            id, sku: items[0].sku, product, kinds: items.length, count: items.reduce((sum, item) => sum + item.count, 0),
            customer: customerLink, amount, status, actions,
          }
        },
        page: state.page, pageSize: 6,
        onPage: page => change({ page }, '已转到第 ' + page + ' 页'),
      })
    },
  })
}
