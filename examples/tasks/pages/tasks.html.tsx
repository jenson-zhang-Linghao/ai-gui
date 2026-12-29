import React from 'react'
import { Plus } from 'lucide-react'
import type { ListTemplateProps } from '@linghao-ai/mdui/ssr'
import { Pager } from '../../shared/list-parts'
import type { TaskRow } from '../app'

export default function TasksHtml({ page, button, field, hint }: ListTemplateProps) {
  const [title, add] = page.toolbar
  const tasks = page.rows as Array<typeof page.rows[number] & TaskRow>
  return <div className="data-list" data-path={page.path}>
    <div className="filters" data-submit={add.ref}>
      <div className="search">{field(title)}</div>
      <button className="primary" {...button(add)}><Plus size={16}/>{add.label}</button>
    </div>
    {hint(add)}
    <table aria-label={page.title}>
      <thead><tr><th>待办任务</th><th>编号</th><th>计划日期</th><th>操作</th></tr></thead>
      <tbody>{tasks.map(({ id, title, date, actions: [complete] }) =>
        <tr key={id}>
          <td>{title}</td><td>#{id}</td><td>{date || '—'}</td>
          <td><div className="row-actions">
            <button className="plain" {...button(complete)}>{complete.label}</button>
          </div></td>
        </tr>)}</tbody>
    </table>
    {!tasks.length && <div className="empty">所有任务均已完成。</div>}
    <Pager page={page} button={button}/>
  </div>
}
