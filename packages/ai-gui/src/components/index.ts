import { isAvailable, optionReason, type Availability, type FieldAvailability, type OptionRestrictions } from './availability.js'
import { bindField, checkName, type ActionDefinition, type FieldDefinition, type FieldSchema } from './fields.js'
import { Page as PageNode, Form, Section, Row, Text, Badge, checkData, lookup, treeBindings,
  type TreeView, type Components, type CustomNode, type ComponentProps } from './tree.js'

// Both server renderers share these controls. Handlers remain in the runtime.
export type Control = FieldAvailability & OptionRestrictions & {
  ref: number
  form?: string
  submit?: boolean
  /** Stable business identity for controls whose label and position can be reused. */
  id?: string
  name?: string
  type: 'text' | 'select' | 'button' | 'quantity' | 'field' | 'action'
  field?: FieldSchema
  operation?: string
  path?: string
  label: string
  value?: string
  required?: boolean
  options?: string[]
  danger?: boolean
  requiresRowId?: boolean
  aliases?: string[]
  batchBoundary?: boolean
  min?: number
  max?: number
}
export function controlAction(control: Control): 'click' | 'fill' {
  return control.type === 'action' || control.type === 'button' ? 'click' : 'fill'
}

export type Cell = string
  | { kind: 'profile'; id: number; name: string }
  | { kind: 'stack'; text: string; detail: string; link?: Control }
  | { kind: 'badge'; text: string; active: boolean; tone?: 'blue' | 'orange' | 'purple' }

export type TableView = {
  kind: 'list'
  title: string
  toolbar: Control[]
  columns: { label: string; heading?: string }[]
  rows: { id: number; cells: Cell[]; actions: Control[] }[]
  current: number
  pages: number
  total: number
  prev?: Control
  next?: Control
  summary?: { label: string; value: string }[]
  previousTitle?: string
}
export type ModalRow = {
  title: string
  aliases?: string[]
  rowId?: number
  detail?: string
  style?: 'choice' | 'item' | 'search' | 'field' | 'total' | 'heading' | 'pager' | 'summary'
  selected?: boolean
  controls?: Control[]
}
export type DialogView = {
  kind: 'form' | 'confirm' | 'detail'
  title: string
  description: string
  formName?: string
  target?: number
  fields: Control[]
  rows?: ModalRow[]
  parent?: string
  presentation?: 'modal' | 'page'
  submit: Control
  cancel: Control
}
export type MenuView = {
  kind: 'menu'
  title: string
  navigation: (Control & { path: string; description: string })[]
}
export type View = (MenuView | ((TableView | DialogView | TreeView) & { navigation?: Control[] })) & { batchHint?: string }
export type Page = View & { path: string; pageTitle: string; background?: Page }

export type Destination = { path: string; replace?: boolean; params?: Record<string, string | number | undefined> }
export type Change<S> = { state: S; message: string; navigate?: Destination; back?: boolean }
type Result<S> = Change<S> | Promise<Change<S>>
type Effect<S> = (value: string) => Result<S>
type TableProps<S, T> = {
  title: string
  toolbar: Control[]
  summary?: TableView['summary']
  batchHint?: string
  data: readonly T[]
  columns: { label: string; heading?: string; cell: (row: T) => Cell }[]
  actions: (row: T) => Control[]
  page: number
  pageSize: number
  onPage: (page: number) => Result<S>
}

export function createComponents<S>(definitions: Components = []) {
  const controls: Control[] = []
  const handlers: Effect<S>[] = []
  function register(props: Omit<Control, 'ref'>, effect: Effect<S>) {
    const control: Control = { ref: controls.length + 1, ...props }
    const options = control.field?.type === 'enum' && control.field.required ? control.field.options : control.options
    if (options?.length && isAvailable(control) && options.every(value => optionReason(control, value)))
      control.disabled = '当前没有可用选项'
    controls.push(control)
    handlers.push(effect)
    return control
  }
  function Field(def: FieldDefinition<S>) {
    const { schema, value, apply } = bindField(def)
    return register({ type: 'field', field: schema, label: schema.label, id: schema.name, value,
      readOnly: def.readOnly, busy: def.busy, disabled: def.disabled,
      disabledOptions: def.type === 'enum' ? def.disabledOptions : undefined }, apply)
  }
  function Action({ name, label, danger, submit, batchBoundary, disabled, busy, onExecute }: ActionDefinition<S>) {
    checkName(name)
    return register({ type: 'action', operation: name, id: name, label, danger, submit, batchBoundary, disabled, busy }, () => onExecute())
  }
  function Input(label: string, value: string, onChange: Effect<S>, options: FieldAvailability & { required?: boolean; name?: string; id?: string } = {}) {
    return register({ type: 'text', label, value, ...options }, onChange)
  }
  function Quantity(label: string, value: number, min: number, max: number, onChange: (value: number) => Result<S>, options: FieldAvailability & { name?: string; id?: string } = {}) {
    return register({ type: 'quantity', ...options, label, value: String(value), min, max }, text => {
      if (!/^\d+$/.test(text) || Number(text) < min || Number(text) > max)
        throw Error(label + '须为 ' + min + ' 至 ' + max + ' 的整数')
      return onChange(Number(text))
    })
  }
  function Select(label: string, value: string, options: string[], onChange: Effect<S>, props: FieldAvailability & OptionRestrictions & { name?: string; id?: string } = {}) {
    return register({ type: 'select', ...props, label, value, options }, onChange)
  }
  function Button(label: string, onClick: () => Result<S>, options: boolean | Availability & { id?: string; danger?: boolean; submit?: boolean; batchBoundary?: boolean } = false) {
    return register({ type: 'button', label, ...(typeof options === 'boolean' ? { danger: options } : options) }, onClick)
  }
  function Custom(name: string, props: ComponentProps, onAction?: Effect<S>): CustomNode {
    const component = lookup(definitions, name)
    const action = component.actions[0]
    if (!!action !== !!onAction) throw Error(name + (action ? ' 缺少动作处理函数' : ' 是只读组件'))
    if (props.data !== undefined) checkData(props.data)
    const { label, id, data, value, danger, batchBoundary, disabled, busy, readOnly } = props
    const node: CustomNode = { kind: 'custom', name, props: { label, id, data, value, danger, batchBoundary, disabled, busy, readOnly } }
    if (action && onAction) {
      node.control = register({ type: action === 'click' ? 'button' : 'text', label, id, value, danger, batchBoundary, disabled, busy, readOnly },
        async input => {
          if (await component.validate?.(input, node.props) === false) throw Error(label + ' 校验失败')
          return onAction(input)
        })
    }
    return node
  }
  function Dialog(props: DialogView & { batchHint?: string }) { return props }
  function Table<T extends { id: number }>(props: TableProps<S, T>): TableView & { batchHint?: string } {
    const { data, pageSize, page, onPage } = props
    if (!Number.isInteger(pageSize) || pageSize <= 0) throw Error('每页条数必须为正整数')
    const pages = Math.max(1, Math.ceil(data.length / pageSize))
    const current = Math.max(1, Math.min(page, pages))
    const offset = (current - 1) * pageSize
    return {
      kind: 'list', title: props.title, toolbar: props.toolbar,
      summary: props.summary, batchHint: props.batchHint, total: data.length, current, pages,
      columns: props.columns.map(({ label, heading }) => ({ label, heading })),
      rows: data.slice(offset, offset + pageSize).map(row => ({
        id: row.id, cells: props.columns.map(col => col.cell(row)), actions: props.actions(row),
      })),
      prev: current > 1 ? Button('上一页', () => onPage(current - 1)) : undefined,
      next: current < pages ? Button('下一页', () => onPage(current + 1)) : undefined,
    }
  }
  return { components: { Page: PageNode, Form, Section, Row, Text, Badge, Field, Action, Custom, Input, Quantity, Select, Button, Dialog, Table }, controls, handlers }
}

export function visibleControls(view: View) {
  if (view.kind === 'menu') return view.navigation
  if (view.kind === 'tree') return [...treeBindings(view).map(b => b.control), ...view.navigation ?? []]
  if (view.kind !== 'list') return [...view.fields, ...(view.rows ?? []).flatMap(row => row.controls ?? []), view.submit, view.cancel, ...view.navigation ?? []]
  return [...view.toolbar, ...view.rows.flatMap(row => [
    ...row.cells.flatMap(c => typeof c !== 'string' && c.kind === 'stack' && c.link ? [c.link] : []),
    ...row.actions,
  ]), view.prev, view.next, ...view.navigation ?? []]
    .filter((c): c is Control => !!c)
}

export function isDialog<V extends View>(view: V): view is V & DialogView {
  return view.kind === 'form' || view.kind === 'confirm' || view.kind === 'detail'
}

export function availableControls(view: View) {
  return visibleControls(view).filter(isAvailable)
}

export function isSubmit(page: Page, c: Control) {
  if (page.kind === 'confirm' || controlAction(c) !== 'click') return false
  if (c.submit !== undefined) return c.submit
  const implicit = (page.kind === 'form' && page.submit === c) || c.batchBoundary
  return !!implicit && visibleControls(page).some(item => controlAction(item) === 'fill')
}

// Resolve ownership from the rendered server components, before parsing any request.
export function bindForms(page: Page, controls: Control[]) {
  if (page.kind === 'tree') {
    for (const { control, form } of treeBindings(page)) if (form) control.form = form
  } else if (page.kind === 'form' && isSubmit(page, page.submit)) {
    const name = page.formName ?? 'edit'
    for (const c of controls) c.form = name
    const first = page.rows?.[0]
    if (first?.style === 'search' && first.controls?.some(c => c.submit)) {
      if (name === 'search') throw Error('表单名称重复：search')
      for (const c of first.controls) c.form = 'search'
    }
  } else if (page.kind === 'list' && page.toolbar.some(c => isSubmit(page, c))) {
    for (const c of page.toolbar) c.form = 'toolbar'
  }
  if (!controls.some(c => c.form)) return
  const submits = new Set(controls.filter(c => isSubmit(page, c)).map(c => c.form))
  for (const c of controls) {
    if (!c.form && (controlAction(c) === 'fill' || isSubmit(page, c))) throw Error('字段和 submit 操作必须位于表单内')
    if (c.form && !submits.has(c.form)) throw Error('表单缺少 submit 操作：' + c.form)
  }
}
