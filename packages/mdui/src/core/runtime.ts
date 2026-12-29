import { bindings } from './identity.js'
import { assertAvailable, assertWritable, isAvailable } from '../components/availability.js'
import type { Components } from '../components/tree.js'
import { bindForms, controlAction, createComponents, isDialog, visibleControls, type Change, type Page, type View } from '../components/index.js'

export type Command =
  | { action: 'read' | 'back' }
  | { action: 'open'; path: string }
  | { action: 'click'; ref: number; files?: ReadonlyMap<string, File> }
  | { action: 'fill'; ref: number; value: string }

export function parseCommand(input: string): Command {
  const s = input.trim()
  if (s === 'read()') return { action: 'read' }
  if (s === 'back()') return { action: 'back' }
  const open = /^open\((["'])(\/[\w/-]*)\1\)$/.exec(s)
  if (open) return { action: 'open', path: open[2] }
  const click = /^click\((\d+)\)$/.exec(s)
  if (click) return { action: 'click', ref: Number(click[1]) }
  const fill = /^fill\((\d+),\s*("(?:[^"\\]|\\.)*")\)$/.exec(s)
  if (fill) return { action: 'fill', ref: Number(fill[1]), value: JSON.parse(fill[2]) }
  throw Error('指令格式错误，请使用 read()、click(编号) 或 fill(编号, "值")')
}

type Definition<S> = {
  path: string
  title: string
  initialState: () => S
  onOpen: (state: S) => Change<S>
  onBack: (state: S) => Change<S>
  render: (state: S, components: ReturnType<typeof createComponents<S>>['components']) => View
}

export function definePage<S>(definition: Definition<S>) {
  function describe(state: S, definitions: Components = []) {
    const { components, controls, handlers } = createComponents<S>(definitions)
    const page: Page = {
      ...definition.render(state, components), path: definition.path, pageTitle: definition.title,
    }
    const visible = visibleControls(page)
    bindForms(page, visible)
    if (page.kind === 'tree') {
      const effects = new Map(controls.map((control, i) => [control, handlers[i]]))
      if (visible.length !== controls.length || new Set(visible).size !== controls.length || visible.some(c => !effects.has(c)))
        throw Error('组件树中不能重复、隐藏或复用其他页面的控件')
      visible.forEach((c, i) => {
        c.ref = i + 1
        controls[i] = c
        handlers[i] = effects.get(c)!
      })
    } else if (visible.length !== controls.length || visible.some((c, i) => controls[i] !== c))
      throw Error('请按显示顺序创建控件，隐藏的控件不能注册操作')

    // Bind a submitted business key to one visible field, including its stable row identity.
    const names = new Set<string>()
    for (const { c, row } of bindings(page)) {
      if (controlAction(c) !== 'fill') continue
      const base = c.field?.name ?? c.name ?? c.id ?? c.label
      const name = row?.id === undefined ? base : base + '.' + row.id
      if (!/^[\p{L}_][\p{L}\p{N}_.-]*$/u.test(name) || ['__proto__', 'prototype', 'constructor'].includes(name))
        throw Error('请为字段「' + c.label + '」指定有效的业务名称')
      const key = (c.form ?? '') + ':' + name
      if (names.has(key)) throw Error('表单字段重名，请指定不同的 name 或 rowId：' + name)
      c.name = name
      names.add(key)
    }

    async function apply(cmd: Command): Promise<Change<S>> {
      if (cmd.action === 'read') return { state, message: '已读取页面 · ' + controls.filter(isAvailable).length + ' 个可用操作' }
      if (cmd.action === 'open') {
        if (cmd.path !== definition.path) throw Error('未知页面')
        return definition.onOpen(state)
      }
      if (cmd.action === 'back') {
        if (isDialog(page)) assertAvailable(page.cancel)
        return definition.onBack(state)
      }
      if (!('ref' in cmd)) throw Error('不支持的操作')
      const c = controls[cmd.ref - 1]
      if (!c) throw Error('当前页面没有此编号，请重新读取')
      assertWritable(c, cmd.action === 'fill' ? cmd.value : undefined)
      if (controlAction(c) !== cmd.action) throw Error('请使用 ' + controlAction(c))
      const value = cmd.action === 'fill' ? cmd.value : ''
      if (c.options && !c.options.includes(value)) throw Error('可选值为 ' + c.options.join('、'))
      if (value.length > 40 || /[\u0000-\u001f\u007f\u2028\u2029]/.test(value)) throw Error('输入超过 40 个字符或含换行、控制符')
      return handlers[c.ref - 1](value, cmd.action === 'click' && cmd.files ? cmd.files : new Map())
    }
    return { page, controls, apply }
  }
  return { ...definition, describe }
}
