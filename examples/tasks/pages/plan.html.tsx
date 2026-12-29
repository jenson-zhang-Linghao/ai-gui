import React from 'react'
import type { TreeTemplateProps } from '@linghao-ai/mdui/ssr'
import type { PlanData } from '../app'

export default function PlanHtml({ page, field, button, hint }: TreeTemplateProps) {
  const { scheduled, unscheduled, children: tasks } = page as PlanData & typeof page
  return <div className="gui-tree" data-path={page.path}>
    <section>
      <h3>安排进度</h3>
      <div className="gui-row">
        <span className="pill active">已安排 {scheduled}</span>
        <span className="pill orange">待安排 {unscheduled}</span>
      </div>
      <span>完成任务后，计划日期会保留在已完成列表中。</span>
    </section>
    <section>
      <h3>待办事项</h3>
      {tasks.map(({ rowId, title, children: [date, complete] }) =>
        <div key={rowId} className="gui-row">
          <small>#{rowId}</small><strong>{title}</strong>
          <div className="gui-field"><span>{date.label}</span>{field(date)}{hint(date)}</div>
          <button className="primary" {...button(complete)}>{complete.label}</button>
        </div>)}
      {!tasks.length && <span>所有任务均已完成。</span>}
    </section>
  </div>
}
