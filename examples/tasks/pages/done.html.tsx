import React from 'react'
import type { ListTemplateProps } from '@linghao-ai/mdui/ssr'
import { Pager } from '../../shared/list-parts'
import type { TaskRow } from '../app'

export default function DoneHtml({ page, button }: ListTemplateProps) {
  const tasks = page.rows as Array<typeof page.rows[number] & TaskRow>
  return <div className="data-list" data-path={page.path}>
    <table aria-label={page.title}>
      <thead><tr><th>已完成任务</th><th>编号</th><th>计划日期</th><th>操作</th></tr></thead>
      <tbody>{tasks.map(({ id, title, date, actions: [restore] }) =>
        <tr key={id}>
          <td><s>{title}</s></td><td>#{id}</td><td>{date || '—'}</td>
          <td><div className="row-actions">
            <button className="plain" {...button(restore)}>{restore.label}</button>
          </div></td>
        </tr>)}</tbody>
    </table>
    {!tasks.length && <div className="empty">还没有已完成的任务</div>}
    <Pager page={page} button={button}/>
  </div>
}
