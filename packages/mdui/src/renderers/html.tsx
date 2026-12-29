import { controlHint, controlState, isAvailable, optionReason } from '../components/availability.js'
import { DefaultField, DraftInput, type HumanFieldRenderers, type HumanActionProps } from './fields.js'
import { registry, lookup, type Components, type ComponentNode, type HumanComponentProps } from '../components/tree.js'
import React, { useEffect, useState, useRef } from 'react'
import { type LucideIcon, LayoutGrid, ChevronDown, ChevronLeft, ChevronRight, Plus, Search, X, ShieldAlert, UserRound, Check, Minus, Trash2, CircleCheck } from 'lucide-react'
import { controlAction, isSubmit, visibleControls, type Cell, type Control, type Page, type ModalRow } from '../components/index.js'

type Bindings = {
  hint: (control: Control) => React.ReactNode
  field: (control: Control) => React.ReactNode
  button: (control: Control) => React.ButtonHTMLAttributes<HTMLButtonElement>
  clear: (control: Control) => React.ButtonHTMLAttributes<HTMLButtonElement>
}

export type ListTemplateProps = Bindings & { page: Extract<Page, { kind: 'list' }> }
export type MenuTemplateProps = Bindings & { page: Extract<Page, { kind: 'menu' }> }
export type TreeTemplateProps = Bindings & { page: Extract<Page, { kind: 'tree' }> }
export type DialogTemplateProps = Bindings & { page: DialogPage }
export type ModalTemplateProps = DialogTemplateProps & {
  row: (row: ModalRow, index: number) => React.ReactNode
  close: React.ButtonHTMLAttributes<HTMLButtonElement>
}

type Theme = {
  menus?: Record<string, React.ComponentType<MenuTemplateProps>>
  trees?: Record<string, React.ComponentType<TreeTemplateProps>>
  editors?: Record<string, React.ComponentType<DialogTemplateProps>>
  modals?: Record<string, React.ComponentType<ModalTemplateProps>>
  lists?: Record<string, React.ComponentType<ListTemplateProps>>
  components?: Components
  fields?: HumanFieldRenderers
  actions?: Record<string, React.ComponentType<HumanActionProps>>
  icons?: Record<string, LucideIcon>
  summaryNote?: (page: Page) => string
  linkTitle?: (label: string) => string
  dialogIcon?: (page: DialogPage) => LucideIcon
  itemIcon?: (page: DialogPage, row: ModalRow) => LucideIcon | undefined
}

type Send = (command: string) => void | Promise<void>
const click = (c: Control) => 'click(' + c.ref + ')'
export const formId = (name?: string) => name && 'gui-form-' + name
const submit = (command: string, form?: string) => ({ form: formId(form), name: 'command', value: command, type: 'submit' as const })
const fieldName = (c: Control) => c.form && c.readOnly ? undefined : 'fields.' + c.name
const fill = (c: Control, value: string) => 'fill(' + c.ref + ', ' + JSON.stringify(value) + ')'

function inputState(c: Control) {
  const state = controlState(c)
  return { form: formId(c.form), disabled: state === 'disabled' || state === 'busy', readOnly: state === 'readOnly' }
}

function Hint({ control }: { control: Control }) {
  const hint = controlHint(control)
  return hint ? <small className="gui-hint">{hint}</small> : null
}

function Field({ c, send, theme }: { c: Control; send: Send; theme: Theme }) {
  if (!c.field) return <LegacyField c={c} send={send}/>
  const Render = theme.fields?.[c.field.type] ?? DefaultField
  const available = isAvailable(c)
  const input = <Render name={fieldName(c)} field={c.field} value={c.value ?? ''} {...inputState(c)} disabledOptions={c.disabledOptions}
    clearButton={available && !c.field.required ? submit(fill(c, '')) : undefined}
    setValue={value => {
      const text = value == null ? '' : String(value)
      if (available && !optionReason(c, text)) return send(fill(c, text))
    }}
    clear={!available || c.field.required ? undefined : () => send(fill(c, ''))}/>
  return available || Render === DefaultField ? input : <fieldset className="gui-blocked" disabled>{input}</fieldset>
}

function LegacyField({ c, send }: { c: Control; send: Send }) {
  if (c.options) return <div className="select">
    <select name={fieldName(c)} form={formId(c.form)} disabled={!isAvailable(c)} aria-label={c.label} value={c.value} onChange={e => send(fill(c, e.target.value))}>
      {c.options.map(o => <option value={o} key={o} disabled={!!optionReason(c, o)} title={optionReason(c, o)}>{o === '全部' ? '全部' + c.label : o}</option>)}
    </select><ChevronDown size={14}/>
  </div>
  return <DraftInput name={fieldName(c)} {...inputState(c)} label={c.label} value={c.value ?? ''} required={c.required} setValue={value => send(fill(c, value))}/>
}

export type HumanProps = {
  page: Page; server?: boolean; send?: Send; hover?: number; onHover?: (ref?: number) => void
}

export function createHuman(theme: Theme = {}) {
  const resolved = { ...theme, components: registry(theme.components) }
  return function Human(props: HumanProps) { return <View {...props} theme={resolved}/> }
}
export const Human = createHuman()

function View({ page, server, send = () => {}, hover, onHover, theme }: HumanProps & { theme: Theme }) {
  function link(c: Control) {
    const hint = controlHint(c)
    const state = controlState(c)
    return { 'data-commit': server && isSubmit(page, c) || undefined,
      ...(hint ? { title: hint, 'aria-description': hint, 'data-state': state,
      'aria-busy': state === 'busy' || undefined, 'aria-disabled': state !== 'readOnly' || undefined,
      ...(controlAction(c) === 'click' && { disabled: true }) } : {}),
      ...(server && controlAction(c) === 'click' ? submit(click(c), isSubmit(page, c) ? c.form : undefined) : {}),
      'data-ref': c.ref, 'data-linked': hover === c.ref || undefined,
      onMouseEnter: () => onHover?.(c.ref), onMouseLeave: () => onHover?.() }
  }
  const bindings: Bindings = {
    field: c => <span style={{ display: 'contents' }} {...link(c)}><Field c={c} theme={theme} send={send}/></span>,
    hint: c => <Hint control={c}/>,
    button: c => ({ type: 'button', ...link(c), onClick: () => send(click(c)) }),
    clear: c => ({ ...submit(fill(c, '')), disabled: !isAvailable(c), onClick: () => send(fill(c, '')) }),
  }
  const Tree = theme.trees?.[page.path]
  const Menu = theme.menus?.[page.path]
  if (page.kind === 'tree' && Tree) return <Tree page={page} {...bindings}/>
  if (page.kind === 'menu' && Menu) return <Menu page={page} {...bindings}/>
  if (page.kind === 'tree') return <div className="gui-tree" data-path={page.path} data-submit={visibleControls(page).find(c => !c.form && isSubmit(page, c))?.ref}>
    <Nodes page={page} nodes={page.children} theme={theme} send={send} link={link}/>
  </div>
  if (page.kind === 'menu') return <div className="feature-menu">
    {page.navigation.map(item => {
      const Icon = theme.icons?.[item.path] ?? LayoutGrid
      return <button key={item.path} {...link(item)} onClick={() => send(click(item))}>
        <span className="feature-icon"><Icon size={21}/></span>
        <span className="feature-text"><strong>{item.label}</strong><small>{item.description}</small><Hint control={item}/></span>
        <ChevronRight size={17}/>
      </button>
    })}
  </div>
  if (page.kind !== 'list' && (page.presentation || page.rows?.length)) {
    return <div className="dialog-stage">
      {page.background && <fieldset className="dialog-background" disabled inert aria-hidden="true">
        <View theme={theme} server={server} page={page.background}/>
      </fieldset>}
      <RowDialog bindings={bindings} theme={theme} key={page.title} page={page} send={send} link={link}/>
    </div>
  }
  if (page.kind !== 'list') {
    const Template = theme.editors?.[page.path]
    if (Template) return <Template page={page} {...bindings}/>
    const Editor = server ? 'div' : 'form'
    return <Editor className="editor" data-submit={page.submit.ref} onSubmit={e => { e.preventDefault(); if (isAvailable(page.submit)) send(click(page.submit)) }}>
      <div className={'dialog-icon ' + (page.kind === 'confirm' ? 'warn' : '')}>
        {page.kind === 'confirm' ? <ShieldAlert/> : <UserRound/>}
      </div>
      <h2>{page.title}</h2><p>{page.description}</p>
      {page.fields.map(c => <label key={c.id ?? c.ref} {...link(c)}>{c.label}<Field theme={theme} c={c} send={send}/><Hint control={c}/></label>)}
      <Hint control={page.submit}/>
      <div className="actions">
        <button type="button" {...link(page.cancel)} onClick={() => send(click(page.cancel))}>{page.cancel.label}</button>
        <button className={page.submit.danger ? 'danger' : 'primary'} {...link(page.submit)}>{page.submit.label}</button>
      </div>
    </Editor>
  }
  const List = theme.lists?.[page.path]
  if (List) return <List page={page} {...bindings}/>
  return <div className="data-list" data-path={page.path}>
    <div className="filters" data-submit={page.toolbar.find(c => isSubmit(page, c))?.ref}>
      {page.toolbar.map(c => c.field ?
        <label key={c.id ?? c.ref} {...link(c)}>{c.label}<Field theme={theme} c={c} send={send}/></label> :
        c.type === 'text' ?
        <div key={c.id ?? c.ref} className="search" {...link(c)}>
          <Search size={16}/><Field theme={theme} c={c} send={send}/>
          {c.value && <button disabled={!isAvailable(c)} className="plain" {...submit(fill(c, ''))} aria-label="清空搜索" onClick={() => send(fill(c, ''))}><X size={14}/></button>}
        </div> : c.type === 'quantity' ?
        <div key={c.id ?? c.ref} {...link(c)}><Stepper c={c} name={c.label} send={send}/></div> : c.type === 'select' ?
        <div key={c.id ?? c.ref} {...link(c)}><Field theme={theme} c={c} send={send}/></div> :
        <button key={c.id ?? c.ref} className="primary" {...link(c)} onClick={() => send(click(c))}><Plus size={16}/>{c.label}</button>)}
    </div>
    {page.toolbar.filter(c => !isAvailable(c)).map(c =>
      <small key={c.ref} className="gui-hint toolbar-hint">{c.label} · {controlHint(c)}</small>)}
    {page.summary && <div className="stat-strip">{page.summary.map(s =>
      <div key={s.label}>{s.label}<strong>{s.value}</strong></div>)}</div>}
    {page.summary && <h3 className="stat-title">{page.title}{theme.summaryNote?.(page)}</h3>}
    <table>
      <thead><tr>{page.columns.map(col => <th key={col.label}>{col.label}</th>)}
        {page.rows.some(r => r.actions.length) && <th>操作</th>}</tr></thead>
      <tbody>{page.rows.map(row => <tr key={row.id}>
        {row.cells.map((cell, i) => <td key={i}>{typeof cell !== 'string' && cell.kind === 'stack'
          ? <div className="stack">
            {cell.link ? <button className="plain" title={theme.linkTitle?.(cell.text) ?? cell.text} {...link(cell.link)}
              onClick={() => send(click(cell.link!))}>{cell.text}</button> : <strong>{cell.text}</strong>}
            <small>{cell.detail}</small></div>
          : <CellView cell={cell}/>}</td>)}
        {page.rows.some(r => r.actions.length) && <td><div className="row-actions">{row.actions.map(c => c.field ?
          <div key={c.id ?? c.ref} {...link(c)}><Field theme={theme} c={c} send={send}/></div> :
          <button className="plain" key={c.id ?? c.ref} {...link(c)} onClick={() => send(click(c))}>{c.label}</button>)}</div></td>}
      </tr>)}</tbody>
    </table>
    {!page.total && <div className="empty">没有匹配的记录</div>}
    <div className="pagination"><span>共 {page.total} 条</span>
      <button aria-label="上一页" disabled={!page.prev} {...page.prev && link(page.prev)}
        onClick={() => page.prev && send(click(page.prev))}><ChevronLeft size={15}/></button>
      <b>{page.current}</b> / {page.pages}
      <button aria-label="下一页" disabled={!page.next} {...page.next && link(page.next)}
        onClick={() => page.next && send(click(page.next))}><ChevronRight size={15}/></button>
    </div>
  </div>
}

function CellView({ cell }: { cell: Exclude<Cell, {kind:'stack'}> }) {
  if (typeof cell === 'string') return <>{cell}</>
  if (cell.kind === 'badge') return <span className={'pill ' + (cell.active ? 'active' : cell.tone || '')}>{cell.text}</span>
  return <div className="profile">
    <span className={'avatar a' + cell.id % 6} aria-hidden>{Array.from(cell.name)[0]}</span>
    <div><strong>{cell.name}</strong><small>ID: {cell.id}</small></div>
  </div>
}

type Link = (control: Control) => React.HTMLAttributes<HTMLElement>
function Stepper({ c, name, send }: { c: Control; name: string; send: Send }) {
  const n = Number(c.value)
  const [text, setText] = useState(c.value!)
  useEffect(() => setText(c.value!), [c.value])
  const update = (next: number) => {
    setText(String(next))
    send(fill(c, String(next)))
  }
  return <div className="stepper">
    <button {...submit(fill(c, String(n - 1)))} aria-label={'减少' + name} disabled={!isAvailable(c) || n <= c.min!} onClick={() => update(n - 1)}><Minus size={13}/></button>
    <input name={fieldName(c)} {...inputState(c)} aria-label={name + '数量'} inputMode="numeric" value={text}
      onFocus={e => e.target.select()} onBlur={() => setText(c.value!)}
      onChange={e => {
        const value = e.currentTarget.value
        if (!value) return setText('')
        if (/^\d+$/.test(value) && Number(value) >= c.min! && Number(value) <= c.max!) update(Number(value))
      }}/>
    <button {...submit(fill(c, String(n + 1)))} aria-label={'增加' + name} disabled={!isAvailable(c) || n >= c.max!} onClick={() => update(n + 1)}><Plus size={13}/></button>
  </div>
}

function Nodes({ page, nodes, theme, send, link }: {
  page: Page; nodes: ComponentNode[]; theme: Theme; send: Send; link: Link
}) {
  const children = (nodes: ComponentNode[]) => <Nodes page={page} nodes={nodes} theme={theme} send={send} link={link}/>
  return <>{nodes.map((node, index) => {
    if ('ref' in node) {
      const key = node.type + ':' + (node.field?.type ?? '') + ':' + (node.id ?? node.ref)
      if (node.field) return <div key={key} className="gui-field" {...link(node)}>
        <span>{node.label}{node.field.required ? ' *' : ''}</span><Field theme={theme} c={node} send={send}/><Hint control={node}/>
      </div>
      if (node.operation && theme.actions && Object.hasOwn(theme.actions, node.operation)) {
        const Render = theme.actions[node.operation]
        const blocked = !isAvailable(node)
        return <fieldset className="gui-blocked" key={key} {...link(node)} disabled={blocked}>
          <Render buttonProps={submit(click(node), isSubmit(page, node) ? node.form : undefined)} name={node.operation} label={node.label} disabled={blocked} busy={!!node.busy}
            danger={node.danger} execute={() => { if (!blocked) send(click(node)) }}/>
          <Hint control={node}/>
        </fieldset>
      }
      if (controlAction(node) === 'click') return <React.Fragment key={key}>
        <button type="button" className={node.danger ? 'danger' : 'primary'}
          {...link(node)} onClick={() => send(click(node))}>{node.label}</button>
        <Hint control={node}/>
      </React.Fragment>
      if (node.type === 'quantity') return <div className="gui-quantity" key={key} {...link(node)}>
        {node.label}<Stepper c={node} name={node.label} send={send}/><Hint control={node}/>
      </div>
      return <label key={key} {...link(node)}>{node.label}<Field theme={theme} c={node} send={send}/><Hint control={node}/></label>
    }
    switch (node.kind) {
      case 'form':
        return <div key={'form:' + node.name} data-submit={visibleControls(page).find(c => c.form === node.name && isSubmit(page, c))?.ref}>
          {children(node.children)}
        </div>
      case 'section':
        return <section key={'section:' + (node.id ?? index)}><h3>{node.title}</h3>{children(node.children)}</section>
      case 'row':
        return <div className="gui-row" key={'row:' + (node.rowId ?? index)}>
          {node.rowId !== undefined && <small>#{node.rowId}</small>}
          {node.title && <strong>{node.title}</strong>}{children(node.children)}
        </div>
      case 'text': return <span key={index}>{node.text}</span>
      case 'badge': return <span key={index} className={'pill ' + (node.tone === 'green' ? 'active' : node.tone)}>{node.text}</span>
      case 'custom': {
        const Render = lookup(theme.components ?? [], node.name).renderHuman as React.ComponentType<HumanComponentProps>
        const c = node.control
        const blocked = !!c && !isAvailable(c)
        return <fieldset className="gui-custom gui-blocked" key={node.name + ':' + (node.props.id ?? index)}
          {...c && link(c)} disabled={blocked}>
          <Render {...node.props}
            inputName={c && fieldName(c)} form={formId(c?.form)}
            buttonProps={c && c.type === 'button' ? submit(click(c), isSubmit(page, c) ? c.form : undefined) : undefined}
            click={() => { if (!blocked && c?.type === 'button') send(click(c)) }}
            fill={value => { if (!blocked && c?.type === 'text') send(fill(c, value)) }}/>
          {c && <Hint control={c}/>}
        </fieldset>
      }
    }
  })}</>
}

type DialogPage = Exclude<Page, { kind: 'list' | 'menu' | 'tree' }>
function RowDialog({ page, send, link, theme, bindings }: { bindings: Bindings; theme: Theme; page: DialogPage; send: Send; link: Link }) {
  const modal = useRef<HTMLDivElement>(null)
  const standalone = page.presentation !== 'modal'
  const Icon = theme.dialogIcon?.(page) ?? LayoutGrid
  const cancel = () => { if (isAvailable(page.cancel)) send(click(page.cancel)) }
  useEffect(() => {
    const el = modal.current
    if (standalone || !el || el.closest('[inert]')) return
    el.focus({ preventScroll: true })
  }, [])
  const Template = theme.modals?.[page.path]
  const close = { ...submit(click(page.cancel)), disabled: !isAvailable(page.cancel), onClick: cancel }
  function renderRow(row: ModalRow, i: number) {
    const choice = row.style === 'choice'
    const controls = row.controls ?? []
    const ItemIcon = theme.itemIcon?.(page, row)
    const caption = <div className="row-caption">
      {row.title && <strong>{row.title}</strong>}{row.detail && <span>{row.detail}</span>}
    </div>
    if (choice) {
      const action = controls[0]
      return <button key={i} className={'dialog-choice' + (row.selected ? ' selected' : '')}
        aria-pressed={!!row.selected} disabled={!action} {...action && link(action)}
        onClick={() => send(click(action))}>
        {caption}{row.selected ? <CircleCheck size={18}/> : <span className="radio-dot"/>}
      </button>
    }
    const qty = controls.find(c => c.type === 'quantity')
    const action = controls.find(c => c.submit)
    return <div data-submit={action?.ref} className={'dialog-row ' + (row.style || '') + (row.selected ? ' selected' : '')} key={i}>
      {ItemIcon && row.style === 'item' && <>
        <button className="dialog-check" aria-label={'选择' + row.title} aria-pressed={!!row.selected}
          {...qty && submit(fill(qty, row.selected ? '0' : '1'))} disabled={!qty || !isAvailable(qty)} onClick={() => qty && send(fill(qty, row.selected ? '0' : '1'))}>
          {row.selected && <Check size={13}/>}
        </button>
        <span className="item-icon"><ItemIcon size={18}/></span>
      </>}
      {(row.title || row.detail) && caption}
      {controls.map(c => {
        if (c.type === 'quantity') return <div key={c.id ?? c.ref} {...link(c)}><Stepper c={c} name={row.title} send={send}/></div>
        if (c.field || c.type === 'text' || c.type === 'select') return <label key={c.id ?? c.ref} data-live={row.style === 'search' && !action || undefined} {...link(c)}>
          {row.style === 'search' ? <Search size={15}/> : c.label}<Field theme={theme} c={c} send={send}/>
        </label>
        const remove = c.label === '移除'
        return <button key={c.id ?? c.ref} {...link(c)} className={remove ? 'icon remove' : 'row-btn'}
          aria-label={remove ? '移除' + row.title : c.label} onClick={() => send(click(c))}>
          {remove ? <Trash2/> : <>{c.label}{c.label.startsWith('选择') && <ChevronRight size={13}/>}</>}
        </button>
      })}
    </div>
  }
  return <div className={standalone ? "draft-page" : "modal-veil"}>
    <div role={standalone ? "region" : "dialog"} tabIndex={-1} ref={modal} data-cancel={page.cancel.ref} data-submit={page.kind === 'form' ? page.submit.ref : undefined} aria-label={page.title} aria-modal={standalone ? undefined : true}
      className={'dialog-modal' + (page.parent ? ' nested' : '')}
      onKeyDown={e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel() }
        if (!standalone && e.key === 'Tab') {
          const nodes = e.currentTarget.querySelectorAll<HTMLElement>('input:not(:disabled),button:not(:disabled)')
          const first = nodes[0], last = nodes[nodes.length - 1]
          if (e.shiftKey && (e.target === first || e.target === e.currentTarget)) { e.preventDefault(); last?.focus() }
          if (!e.shiftKey && e.target === last) { e.preventDefault(); first?.focus() }
        }
      }}>
      {Template ? <Template page={page} {...bindings} row={renderRow} close={close}/> : <>
        <div className="dialog-top">
          <div className="modal-icon"><Icon size={19}/></div>
          <div><h2>{page.title}</h2><p>{page.description}</p></div>
          <button className="icon" {...close} aria-label={standalone ? "取消新增" : "关闭弹窗"}><X/></button>
        </div>
        <div className="dialog-body">
          {page.fields.map(c => <label key={c.id ?? c.ref} {...link(c)}>{c.label}<Field theme={theme} c={c} send={send}/><Hint control={c}/></label>)}
          {page.rows?.map(renderRow)}
        </div>
        <div className="dialog-bottom">
          <Hint control={page.submit}/>
          <button {...link(page.cancel)} onClick={cancel}>{page.cancel.label}</button>
          <button {...link(page.submit)} className={page.submit.danger ? 'danger' : 'primary'}
            onClick={() => send(click(page.submit))}>{page.submit.label}</button>
        </div>
      </>}
    </div>
  </div>
}
