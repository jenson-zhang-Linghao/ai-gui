import type { FieldAvailability } from './availability.js'
import type { Control } from './index.js'

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }
export type ComponentProps = FieldAvailability & {
  label: string
  id?: string
  value?: string
  data?: JsonValue
  danger?: boolean
  batchBoundary?: boolean
}
export type HumanComponentProps = ComponentProps & {
  inputName?: string
  form?: string
  buttonProps?: { type: 'submit'; form?: string; name: string; value: string }
  click: () => void
  fill: (value: string) => void
}
export type ComponentDefinition = {
  name: string
  actions: readonly [] | readonly ['click'] | readonly ['fill']
  validate?: (value: string, props: ComponentProps) => boolean | void | Promise<boolean | void>
  renderAI: (props: ComponentProps) => string
  // Keep the Node entry independent of React and its type declarations.
  renderHuman: (props: HumanComponentProps) => unknown
}
export type Components = readonly ComponentDefinition[]

export function defineComponent(definition: ComponentDefinition): ComponentDefinition {
  const { name, actions, validate, renderAI, renderHuman } = definition
  if (typeof name !== 'string' || !/^[A-Za-z][\w.-]*$/.test(name)) throw Error('无效的组件名称 ' + name)
  if (!Array.isArray(actions) || actions.length > 1 || (actions.length && !['click', 'fill'].includes(actions[0])))
    throw Error(name + ' 只支持只读、click 或 fill')
  if (typeof renderAI !== 'function' || typeof renderHuman !== 'function' ||
    (validate !== undefined && typeof validate !== 'function')) throw Error(name + ' 的组件定义不完整')
  return Object.freeze({ ...definition, actions: Object.freeze([...actions]) as ComponentDefinition['actions'] })
}

export function registry(components: Components = []): Components {
  const names = new Set<string>()
  return Object.freeze(components.map(component => {
    if (names.has(component.name)) throw Error('重复注册组件 ' + component.name)
    names.add(component.name)
    return defineComponent(component)
  }))
}

export function lookup(components: Components, name: string) {
  const component = components.find(entry => entry.name === name)
  if (!component) throw Error('未注册组件 ' + name)
  return component
}

// Only data crosses SSE. Reject values which JSON would silently change or drop.
export function checkData(value: unknown, parents = new Set<object>()) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string' || Number.isFinite(value)) return
  if (typeof value !== 'object' || parents.has(value) ||
    (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null))
    throw Error('组件数据必须为可序列化的 JSON')
  parents.add(value)
  for (const child of Array.isArray(value) ? value : Object.values(value)) checkData(child, parents)
  parents.delete(value)
}

export type FormNode = { kind: 'form'; name: string; children: ComponentNode[] }
export type SectionNode = { kind: 'section'; title: string; id?: string; children: ComponentNode[] }
export type RowNode = { kind: 'row'; title?: string; rowId?: number; aliases?: string[]; children: ComponentNode[] }
export type CustomNode = { kind: 'custom'; name: string; props: ComponentProps; control?: Control }
export type ComponentNode = Control | FormNode | SectionNode | RowNode | CustomNode
  | { kind: 'text'; text: string }
  | { kind: 'badge'; text: string; tone: 'blue' | 'orange' | 'purple' | 'green' | 'gray' }
export type TreeView = {
  kind: 'tree'
  title: string
  children: ComponentNode[]
  previousTitle?: string
  batchHint?: string
}

export function Page(props: Omit<TreeView, 'kind'>): TreeView { return { ...props, kind: 'tree' } }
export function Form(props: Omit<FormNode, 'kind'>): FormNode { return { ...props, kind: 'form' } }
export function Section(props: Omit<SectionNode, 'kind'>): SectionNode { return { ...props, kind: 'section' } }
export function Row(props: Omit<RowNode, 'kind'>): RowNode { return { ...props, kind: 'row' } }
export function Text(text: string): ComponentNode { return { kind: 'text', text } }
export function Badge(text: string, tone: Extract<ComponentNode, { kind: 'badge' }>['tone'] = 'blue'): ComponentNode {
  return { kind: 'badge', text, tone }
}

type Path = [string, string | number | undefined][]
type TreeBinding = { control: Control; path: Path; form?: string; row?: RowNode }

// Derive both action order and identity from the visible tree. Group names and
// stable row IDs survive insertion of unrelated siblings.
export function treeBindings(view: TreeView) {
  const result: TreeBinding[] = []
  const parents = new Set<ComponentNode>()
  const names = new Set<string>()
  function walk(children: ComponentNode[], path: Path, row?: RowNode, form?: string) {
    for (const node of children) {
      if ('children' in node) {
        if (parents.has(node)) throw Error('组件树中存在循环引用')
        parents.add(node)
        if (node.kind === 'form') {
          if (form) throw Error('表单不能嵌套')
          if (row) throw Error('请将 Row 放在 Form 内')
          if (!/^[\p{L}_][\p{L}\p{N}_.-]*$/u.test(node.name)) throw Error('表单名称无效')
          if (names.has(node.name)) throw Error('表单名称重复：' + node.name)
          names.add(node.name)
          if (!node.children.length) throw Error('表单不能为空')
        }
        const id = node.kind === 'form' ? node.name : node.kind === 'section' ? node.id ?? node.title : node.rowId ?? node.title
        walk(node.children, [...path, [node.kind, id]], node.kind === 'row' ? node : row, node.kind === 'form' ? node.name : form)
        parents.delete(node)
      } else if ('ref' in node) {
        result.push({ control: node, path, row, form })
      } else if (node.kind === 'custom' && node.control) {
        result.push({ control: node.control, path: [...path, ['custom', node.name]], row, form })
      }
    }
  }
  walk(view.children, [])
  return result
}
