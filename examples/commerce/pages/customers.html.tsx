import React from 'react'
import { Plus, ContactRound } from 'lucide-react'
import type { DialogTemplateProps, ListTemplateProps } from '@linghao-ai/mdui/ssr'
import { Pager, Person, SearchBox } from '../../shared/list-parts'
import type { CustomerRow } from './customers.page'

export default function CustomersHtml({ page, field, clear, button }: ListTemplateProps) {
  const [query, level, create] = page.toolbar
  const customers = page.rows as Array<typeof page.rows[number] & CustomerRow>
  return <div className="data-list" data-path={page.path}>
    <div className="filters">
      <SearchBox query={query} field={field} clear={clear}/>
      {field(level)}
      <button className="primary" {...button(create)}><Plus size={16}/>{create.label}</button>
    </div>
    <table aria-label={page.title}>
      <thead><tr><th>客户</th><th>等级 / 城市</th><th>有效订单</th><th>操作</th></tr></thead>
      <tbody>{customers.map(row => <tr key={row.id}>
        <td><Person id={row.id} name={row.name}/></td>
        <td><div className="stack"><strong>{row.level}</strong><small>{row.city || '未填写'}</small></div></td>
        <td><div className="stack"><strong>{row.count} 笔</strong><small>{row.due}</small></div></td>
        <td><div className="row-actions">{row.actions.map(action =>
          <button className="plain" key={action.ref} {...button(action)}>{action.label}</button>)}</div></td>
      </tr>)}</tbody>
    </table>
    {!customers.length && <div className="empty">没有匹配的客户</div>}
    <Pager page={page} button={button}/>
  </div>
}

export function CustomerEditor({ page, field, button, hint }: DialogTemplateProps) {
  const [name, city, level] = page.fields
  return <div className="editor" data-submit={page.submit.ref}>
    <div className="dialog-icon"><ContactRound/></div>
    <h2>{page.title}</h2><p>{page.description}</p>
    <label>{name.label}{field(name)}{hint(name)}</label>
    <label>{city.label}{field(city)}{hint(city)}</label>
    <label>{level.label}{field(level)}{hint(level)}</label>
    {hint(page.submit)}
    <div className="actions">
      <button {...button(page.cancel)}>{page.cancel.label}</button>
      <button className="primary" {...button(page.submit)}>{page.submit.label}</button>
    </div>
  </div>
}
