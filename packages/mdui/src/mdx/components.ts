import { Fragment } from './jsx-runtime.js'
import { controlHint, optionReason } from '../components/availability.js'
import { describeField, type AIFieldRenderers } from './fields.js'
import { lookup, type ComponentNode, type Components } from '../components/tree.js'
import { controlAction, isSubmit, isDialog, type Cell, type Control, type Page } from '../components/index.js'

// Keep user-entered values from introducing Markdown operations.
export function escapeData(text: string) {
  return text.replace(/^(\s*):::/, '$1\\u003a::').replace(/[\[\]<>\r\n\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
}

// A missing component occupies a whole MDX block. Remove its separator too.
const absent = '\u0000'
const withoutRefs = (line: string) => line.replace(/\[([^\]]+)\]\((?:click|submit):\d+\)/g, '$1')

export function createMarkdownComponents(page: Page, version: number, base?: string, definitions: Components = [],
  aiFields: AIFieldRenderers = {}) {
  function cellText(cell: Cell) {
    if (typeof cell === 'string') return escapeData(cell)
    if (cell.kind === 'stack') return (cell.link ? control(cell.link) : escapeData(cell.text)) + ' ' + escapeData(cell.detail)
    return cell.kind === 'profile' ? cell.id + ' ' + escapeData(cell.name) : escapeData(cell.text)
  }

  function status(c: Control) {
    const hint = controlHint(c)
    const options = c.field?.type === 'enum' ? c.field.options : c.options
    const notices = options?.flatMap(value => {
      const reason = optionReason(c, value)
      return reason ? [value + ' 暂不可选 · ' + reason] : []
    }) ?? []
    if (hint) notices.unshift(hint)
    return notices.map(text => '（' + escapeData(text) + '）').join('')
  }

  function control(c: Control) {
    return describe(c) + status(c)
  }

  function describe(c: Control) {
    const label = escapeData(c.label)
    const locked = controlHint(c) ? ':locked' : ''
    if (controlAction(c) === 'click') return '[' + label + '](' + (isSubmit(page, c) ? 'submit' : 'click') + ':' + c.ref + ')'
    const search = page.kind === 'form' && page.rows?.some(row => row.style === 'search' && row.controls?.includes(c))
    const type = c.field?.type ?? (search ? 'search' : c.type === 'quantity' ? 'integer' : c.type)
    const prefix = '[' + c.name + ':' + type + locked + '] ' + label + ' = '
    if (c.field) return prefix + escapeData(describeField(c.field, c.value ?? '', aiFields, c))
    if (c.type === 'quantity') return prefix + c.value + ' (整数，≥ ' + c.min + '，≤ ' + c.max + '，必填)'
    const choices = c.options?.filter(value => !optionReason(c, value))
    const options = choices?.length ? ' (可选 ' + choices.map(v => escapeData(JSON.stringify(v))).join(' / ') + ')' : ''
    return prefix + escapeData(JSON.stringify(c.value ?? '')) + options + (c.required ? ' (必填)' : '')
  }

  const list = page.kind === 'list' ? page : undefined
  const dialog = isDialog(page) ? page : undefined
  const previous = base && new Set(base.split('\n').map(withoutRefs))
  let compacted = false

  function rows(entries: { text: string; short?: string }[]) {
    const changed: string[] = []
    const unchanged: string[] = []
    for (const { text, short } of entries) {
      if (short && previous && short.length < text.length && previous.has(withoutRefs(text))) unchanged.push(short)
      else changed.push(text)
    }
    if (unchanged.length) {
      compacted = true
      changed.push('未变行（仅操作）', ...unchanged)
    }
    return changed.join('\n')
  }

  // Inline primitives let an MDL template choose its own order, text and line breaks.
  function Text({ value }: { value: string | number }) {
    return escapeData(String(value))
  }
  function Field({ control: c }: { control: Control }) {
    if (controlAction(c) !== 'fill') throw Error('Field 需要可填写的控件')
    return control(c)
  }
  function Action({ control: c }: { control: Control }) {
    if (controlAction(c) !== 'click') throw Error('Action 需要可执行的控件')
    return control(c)
  }
  function Rows({ entries }: { entries: { text: string; short?: string }[] }) {
    return rows(entries)
  }

  function Location() {
    let line = page.path + ' · v' + version
    if (dialog && (dialog.presentation === 'modal' || dialog.parent)) {
      line += ' · 弹窗' + (dialog.parent ? ' · 上一层 ' + escapeData(dialog.parent) : '')
    }
    if (page.kind === 'confirm') line += ' · 核对（确认=' + page.submit.ref + '，返回=' + page.cancel.ref + '）'
    return line + '\n'
  }

  function Menu() {
    if (page.kind !== 'menu') return absent
    return page.navigation.map(item => '- ' + control(item) + ' ' + item.path + '\n  ' + escapeData(item.description)).join('\n\n') + '\n'
  }

  function form(name: string, content: string) {
    return ':::form ' + name + '\n' + content + '\n:::'
  }

  function Form({ name, children }: { name?: string; children: unknown }) {
    const body = Fragment({ children })
    return name ? form(name, body) : body
  }

  function Tree() {
    if (page.kind !== 'tree') return absent
    function render(node: ComponentNode, depth: number): string {
      if ('ref' in node) return control(node)
      switch (node.kind) {
        case 'text': case 'badge': return escapeData(node.text)
        case 'form': return form(node.name, node.children.map(child => render(child, depth)).join('\n'))
        case 'section': {
          const heading = '#'.repeat(Math.min(depth, 6)) + ' ' + escapeData(node.title)
          return [heading, ...node.children.map(child => render(child, depth + 1))].join('\n')
        }
        case 'row':
          return [node.rowId !== undefined ? '#' + node.rowId : '', escapeData(node.title ?? ''),
            ...node.children.map(child => render(child, depth))].filter(Boolean).join('  ')
        case 'custom': {
          const text = lookup(definitions, node.name).renderAI(node.props)
          if (typeof text !== 'string' || !text.trim()) throw Error(node.name + ' 需要返回非空文本')
          return node.control ? control({ ...node.control, label: text }) : escapeData(text)
        }
      }
    }
    return page.children.map(child => render(child, 2)).join('\n') + '\n'
  }

  function Filters({ title = '筛选与操作' } = {}) {
    if (!list?.toolbar.length) return absent
    const content = list.toolbar.map(control).join('\n')
    return ['## ' + title, list.toolbar[0].form ? form(list.toolbar[0].form, content) : content, ''].join('\n')
  }

  function Summary({ note = '' } = {}) {
    if (!list?.summary) return absent
    const values = list.summary.map(c => escapeData(c.label + ' ' + c.value)).join(' · ')
    return values + (note ? '\n' + note : '') + '\n'
  }

  function Table() {
    if (!list) return absent
    const columns = list.columns.map(c => c.heading || c.label)
    if (list.rows.some(r => r.actions.length)) columns.push('操作')
    const content = rows(list.rows.map(entry => {
      const identity = entry.cells[0]
      const links = entry.cells.flatMap(cell => typeof cell !== 'string' && cell.kind === 'stack' && cell.link ? [cell.link] : [])
      const actions = [...links, ...entry.actions].map(control)
      return {
        text: [...entry.cells.map(cellText), ...entry.actions.map(control)].join(' '),
        short: [identity === undefined ? '#' + entry.id : withoutRefs(cellText(identity)), ...actions].join(' '),
      }
    }))
    return ['## ' + escapeData(list.title) + ' (' + list.total + ')', columns.join('  '), content || '无匹配记录', ''].join('\n')
  }

  function Pagination({ title = '分页' } = {}) {
    if (!list) return absent
    return '## ' + title + '\n' + ['第 ' + list.current + '/' + list.pages + ' 页',
      list.prev ? control(list.prev) : '上一页（已到首页）',
      list.next ? control(list.next) : '下一页（已到末页）'].filter(Boolean).join('  ')
  }

  function Description() {
    return dialog ? escapeData(dialog.description) + '\n' : absent
  }

  // Fields, Items and Actions can be placed separately by an MDX template.
  const owner = dialog?.submit.form
  const search = dialog?.rows?.[0]
  const searchControls = search?.style === 'search' && search.controls?.[0]?.form !== owner ? search.controls : undefined
  const items = searchControls ? dialog?.rows?.slice(1) : dialog?.rows
  function openForm() {
    if (!owner) return ''
    const prefix = searchControls ? form('search', searchControls.map(control).join('  ')) + '\n' : ''
    return prefix + ':::form ' + owner + '\n'
  }

  function Fields() {
    return dialog?.fields.length ? openForm() + dialog.fields.map(control).join('\n') : absent
  }

  function Items() {
    if (!items?.length) return absent
    return (dialog?.fields.length ? '' : openForm()) + rows(items.map(entry => {
      const name = [entry.selected ? '已选' : '', escapeData(entry.title)].filter(Boolean).join(' ')
      const actions = (entry.controls ?? []).map(control)
      const text = [name, escapeData(entry.detail || ''), ...actions].filter(Boolean).join(' ')
      const short = entry.style === 'item' || entry.style === 'choice' ? [name, ...actions].join(' ') : undefined
      return { text, short }
    })) + '\n'
  }

  function Actions() {
    if (!dialog) return absent
    const prefix = dialog.fields.length || items?.length ? '' : openForm()
    return prefix + control(dialog.submit) + '  ' + control(dialog.cancel) + (owner ? '\n:::' : '')
  }

  function Dialog() {
    if (!dialog) return absent
    return [Description(), Fields(), Items(), Actions()].filter(s => s !== absent).join('\n')
  }

  function Navigation() {
    if (!page.navigation || page.kind === 'menu') return absent
    const previousTitle = page.kind === 'tree' ? page.previousTitle : list?.previousTitle
    return '导航 ' + page.navigation.map(control).join('  ') + (previousTitle ? '  back() 返回' + previousTitle : '')
  }

  function BatchHint() {
    return page.batchHint ? '批次提示 · ' + escapeData(page.batchHint) : absent
  }

  function finish(text: string) {
    const lines = text.split('\n').filter(line => line !== absent)
    if (compacted) lines[1] += ' · Δ'
    return lines.join('\n')
  }
  return {
    components: { Text, Field, Action, Rows, Form, Location, Menu, Tree, Filters, Summary, Table, Pagination, Description, Fields, Items, Actions, Dialog, Navigation, BatchHint },
    finish,
  }
}
