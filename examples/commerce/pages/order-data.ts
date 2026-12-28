// All prices and totals are in integer cents. This catalog and the addresses are local demo data.
export const products = [
  { name: '无线鼠标', price: 12900, stock: 25 },
  { name: '机械键盘', price: 39900, stock: 12 },
  { name: '电脑支架', price: 8900, stock: 17 },
  { name: '蓝牙耳机', price: 25900, stock: 8 },
  { name: '桌面音箱', price: 19900, stock: 9 },
  { name: '充电器', price: 7900, stock: 20 },
  { name: '高清摄像头', price: 32900, stock: 6 },
  { name: '便携硬盘', price: 56900, stock: 4 },
  { name: '扩展坞', price: 16900, stock: 3 },
  { name: '移动电源', price: 9900, stock: 0 },
]
export const coupons = [
  { name: '不使用优惠券', minimum: 0, discount: 0 },
  { name: '满300减30', minimum: 30000, discount: 3000 },
  { name: '满600减80', minimum: 60000, discount: 8000 },
]
export const statuses = ['待付款', '待发货', '已发货', '已完成', '已取消'] as const
export const methods = ['门店自提', '标准快递', '加急快递'] as const
type Status = typeof statuses[number]
export type Shipping = { method: typeof methods[number]; recipient: string; address: string; phone: string }
export type Item = { sku: number; count: number }
export type Basket = { items: Item[]; coupon: number; shipping: Shipping }
export type Draft = Basket & { userId?: number; id?: number; note: string }
export type Order = Draft & { id: number; userId: number; status: Status }
export type Overlay =
  | { kind: 'products'; items: Item[]; query: string; page: number }
  | { kind: 'customers'; userId?: number; query: string; page: number }
  | { kind: 'shipping'; shipping: Shipping }
  | { kind: 'coupon'; coupon: number }
  | { kind: 'review' }

export type OrderDialog =
  | { kind: 'editor'; draft: Draft; overlay?: Overlay }
  | { kind: 'detail'; order: Order }
  | { kind: 'confirm'; order: Order; payment?: boolean }

export type State = {
  orders: Order[]
  query: string
  status: string
  page: number
  dialog?: OrderDialog
}

export const transitions: Partial<Record<Status, { action: string; next: Status }>> = {
  待付款: { action: '取消', next: '已取消' },
  待发货: { action: '发货', next: '已发货' },
  已发货: { action: '完成', next: '已完成' },
}
export const money = (cents: number) => '¥' + (cents / 100).toFixed(2)
export const home = (orders: Order[]): State => ({ orders, query: '', status: '全部', page: 1 })
export const emptyShipping = (): Shipping => ({ method: '门店自提', recipient: '', address: '', phone: '' })

export function totals(basket: Basket) {
  const subtotal = basket.items.reduce((sum, line) => sum + line.count * products[line.sku].price, 0)
  const { method } = basket.shipping
  const freight = !subtotal || method === '门店自提' ? 0 : method === '加急快递' ? 2000 : subtotal >= 29900 ? 0 : 1200
  const coupon = coupons[basket.coupon]
  const discount = subtotal >= coupon.minimum ? coupon.discount : 0
  return { subtotal, discount, freight, due: subtotal + freight - discount }
}

// Pending orders count toward receivables. Cancelled orders contribute no money.
export function orderAmounts(order: Order) {
  const valid = order.status !== '已取消'
  const due = valid ? totals(order).due : 0
  return { valid, due, paid: order.status === '待付款' ? 0 : due }
}

export function aggregate(orders: Order[]) {
  let count = 0, due = 0, paid = 0
  for (const order of orders) {
    const amounts = orderAmounts(order)
    count += Number(amounts.valid)
    due += amounts.due
    paid += amounts.paid
  }
  return { count, due, paid }
}

export function available(orders: Order[], sku: number, editingId?: number) {
  return products[sku].stock - orders.reduce((used, order) => {
    if (order.id === editingId || order.status === '已取消') return used
    return used + (order.items.find(i => i.sku === sku)?.count ?? 0)
  }, 0)
}

export function updateItems(items: Item[], sku: number, count: number) {
  if (!count) return items.filter(item => item.sku !== sku)
  if (!items.some(item => item.sku === sku)) return [...items, { sku, count }]
  return items.map(item => item.sku === sku ? { sku, count } : item)
}

export function shippingIssue(shipping: Shipping) {
  if (shipping.method === '门店自提') return
  if (!shipping.recipient.trim() || !shipping.address.trim()) return '请填写收货人和收货地址'
  if (!/^1\d{10}$/.test(shipping.phone)) return '请填写 11 位模拟手机号'
}

export function draftIssue(draft: Draft, state: State) {
  if (!draft.userId) return '请先选择客户'
  if (!draft.items.length) return '请至少选择一种商品'
  for (const line of draft.items) {
    if (line.count < 1 || line.count > available(state.orders, line.sku, draft.id))
      return products[line.sku].name + ' 数量超出库存'
  }
  if (totals(draft).subtotal < coupons[draft.coupon].minimum) return '未达到优惠券使用门槛'
  return shippingIssue(draft.shipping)
}

export function validateDraft(draft: Draft, state: State) {
  const issue = draftIssue(draft, state)
  if (issue) throw Error(issue)
}

export function initialOrders() {
  const seed = [
    [101, 0, 1], [102, 1, 0], [103, 2, 2], [104, 3, 3], [105, 4, 1], [106, 5, 4],
    [101, 3, 0], [107, 1, 3], [108, 2, 1], [109, 4, 2], [110, 5, 0], [102, 0, 1],
    [101, 1, 3], [111, 3, 2], [112, 4, 1], [105, 2, 0], [113, 5, 4], [114, 0, 3],
  ]
  return home(seed.map(([userId, sku, status], i) => ({
    id: 1001 + i, userId, items: [{ sku, count: 1 }], coupon: 0, shipping: emptyShipping(), note: '', status: statuses[status],
  })))
}
