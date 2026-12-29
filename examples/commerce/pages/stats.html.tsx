import React from 'react'
import type { ListTemplateProps } from '@linghao-ai/mdui/ssr'
import { Pager, Person } from '../../shared/list-parts'
import type { StatsRow } from './stats.page'

export default function StatsHtml({ page, field, button }: ListTemplateProps) {
  const [group, status] = page.toolbar
  const byCustomer = group.value === '按客户'
  const groups = page.rows as Array<typeof page.rows[number] & StatsRow>
  return <div className="data-list" data-path={page.path}>
    <div className="filters">{field(group)}{field(status)}</div>
    <div className="stat-strip">{page.summary?.map(stat =>
      <div key={stat.label}>{stat.label}<strong>{stat.value}</strong></div>)}</div>
    <h3 className="stat-title">{page.title}</h3>
    <table aria-label={page.title}>
      <thead><tr><th>{byCustomer ? '客户' : '状态'}</th><th>笔数</th><th>应付金额</th><th>已收款</th><th>操作</th></tr></thead>
      <tbody>{groups.map(row => <tr key={row.id}>
        <td>{byCustomer ? <Person id={row.id} name={row.name}/> : row.name}</td>
        <td>{row.count}</td><td>{row.amount}</td><td>{row.paid}</td>
        <td><div className="row-actions">
          <button className="plain" {...button(row.actions[0])}>{row.actions[0].label}</button>
        </div></td>
      </tr>)}</tbody>
    </table>
    {!groups.length && <div className="empty">没有匹配的订单</div>}
    <Pager page={page} button={button}/>
  </div>
}
