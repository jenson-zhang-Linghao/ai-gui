import React from 'react'
import { ChevronLeft, ChevronRight, Package, Plus, Search, X } from 'lucide-react'
import type { ListTemplateProps } from '@linghao-ai/mdui/ssr'
import { productIcons } from '../icons'
import type { OrderRow } from './orders.page'

const tone = {
  待付款: 'orange', 待发货: 'blue', 已发货: 'purple', 已完成: 'active', 已取消: '',
} satisfies Record<OrderRow['status'], string>

export default function OrdersHtml({ page, field, button, clear }: ListTemplateProps) {
  const [query, status, create] = page.toolbar
  const orders = page.rows as Array<typeof page.rows[number] & OrderRow>

  return <div className="data-list orders-list" data-path={page.path}>
    <div className="filters">
      <div className="search">
        <Search size={16}/>{field(query)}
        {query.value && <button className="plain" {...clear(query)} aria-label="清空搜索"><X size={14}/></button>}
      </div>
      {field(status)}
      <button className="primary" {...button(create)}><Plus size={16}/>{create.label}</button>
    </div>

    {page.summary && <>
      <div className="stat-strip">{page.summary.map(stat =>
        <div key={stat.label}>{stat.label}<strong>{stat.value}</strong></div>)}</div>
      <h3 className="stat-title">{page.title} · 有效订单含待付款，不含已取消</h3>
    </>}

    <table aria-label={page.title}>
      <thead><tr><th>商品 / 单号</th><th>客户 / 应付</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>{orders.map(order => {
        const Icon = productIcons[order.sku] ?? Package
        const quantity = order.kinds > 1 ? '等 ' + order.count + ' 件' : order.count > 1 ? '× ' + order.count : ''
        return <tr key={order.id} data-order={order.id}>
          <td><div className="profile">
            <span className="avatar" aria-hidden="true"><Icon size={17}/></span>
            <div><strong>{order.product}</strong><small>#{order.id} {quantity}</small></div>
          </div></td>
          <td><div className="stack">
            <button className="plain" title={'查看用户 ' + order.customer.label} {...button(order.customer)}>
              {order.customer.label}
            </button>
            <small>{order.amount}</small>
          </div></td>
          <td><span className={'pill ' + tone[order.status]}>{order.status}</span></td>
          <td><div className="row-actions">{order.actions.map(action =>
            <button key={action.ref} className="plain" {...button(action)}>{action.label}</button>)}</div></td>
        </tr>
      })}</tbody>
    </table>
    {!orders.length && <div className="empty">没有匹配的订单</div>}

    <div className="pagination">
      <span>共 {page.total} 笔订单</span>
      <button aria-label="上一页" {...(page.prev ? button(page.prev) : { disabled: true })}><ChevronLeft size={16}/></button>
      <b>{page.current}</b> / {page.pages}
      <button aria-label="下一页" {...(page.next ? button(page.next) : { disabled: true })}><ChevronRight size={16}/></button>
    </div>
  </div>
}
