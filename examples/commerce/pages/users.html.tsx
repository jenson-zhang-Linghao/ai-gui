import React from 'react'
import { Plus, ShieldAlert, UserRound } from 'lucide-react'
import type { DialogTemplateProps, ListTemplateProps } from '@linghao-ai/mdui/ssr'
import { Pager, Person, SearchBox } from '../../shared/list-parts'
import type { UserRow } from './users.page'

export default function UsersHtml({ page, field, clear, button }: ListTemplateProps) {
  const [query, status, create] = page.toolbar
  const users = page.rows as Array<typeof page.rows[number] & UserRow>
  return <div className="data-list" data-path={page.path}>
    <div className="filters">
      <SearchBox query={query} field={field} clear={clear}/>
      {field(status)}
      <button className="primary" {...button(create)}><Plus size={16}/>{create.label}</button>
    </div>
    <table aria-label={page.title}>
      <thead><tr><th>用户</th><th>角色</th><th>状态</th><th>操作</th></tr></thead>
      <tbody>{users.map(row => <tr key={row.id}>
        <td><Person id={row.id} name={row.name}/></td>
        <td>{row.role}</td>
        <td><span className={row.status === '正常' ? 'pill active' : 'pill'}>{row.status}</span></td>
        <td><div className="row-actions">{row.actions.map(action =>
          <button className="plain" key={action.ref} {...button(action)}>{action.label}</button>)}</div></td>
      </tr>)}</tbody>
    </table>
    {!users.length && <div className="empty">没有匹配的用户</div>}
    <Pager page={page} button={button}/>
  </div>
}

export function UserEditor({ page, field, button, hint }: DialogTemplateProps) {
  const confirm = page.kind === 'confirm'
  const Icon = confirm ? ShieldAlert : UserRound
  return <div className="editor" data-submit={page.submit.ref}>
    <div className={confirm ? 'dialog-icon warn' : 'dialog-icon'}><Icon/></div>
    <h2>{page.title}</h2><p>{page.description}</p>
    {!confirm && page.fields.map(input => <label key={input.ref}>{input.label}{field(input)}{hint(input)}</label>)}
    {hint(page.submit)}
    <div className="actions">
      <button {...button(page.cancel)}>{page.cancel.label}</button>
      <button className={page.submit.danger ? 'danger' : 'primary'} {...button(page.submit)}>{page.submit.label}</button>
    </div>
  </div>
}
