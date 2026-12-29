import { fileError, isFile } from './protocol.js'
import { assertWritable } from './components/availability.js'
import { bindings, sameAction } from './core/identity.js'
import { controlAction, isSubmit, visibleControls, type Page } from './components/index.js'
import { parseCommand, type Command } from './core/runtime.js'

// Only the server can tell whether a queued keystroke still targets the same control.
export function continuingRefs(page: Page, next: Page) {
  const before = bindings(page), after = bindings(next)
  const search = page.kind === 'form' && page.rows?.[0]?.style === 'search' ? page.rows[0] : undefined
  return before.filter(({ c }) => {
    const edit = controlAction(c) === 'fill'
    const allowed = search ? edit && search.controls?.some(item => item.ref === c.ref)
      : edit || page.kind === 'form' || page.kind === 'tree'
    return allowed && sameAction(before, after, c.ref)
  }).map(({ c }) => c.ref)
}

export function nativeSubmission(body: string) {
  const form = new URLSearchParams(body)
  const fields: Record<string, string> = Object.create(null)
  for (const [key, value] of form) {
    if (form.getAll(key).length !== 1) throw Error('表单包含重复字段')
    if (key.startsWith('fields.')) fields[key.slice(7)] = value
    else if (key !== 'version' && key !== 'command' && key !== 'view') throw Error('表单字段无效')
  }
  if (!form.has('version')) throw Error('需要页面版本')
  const version = Number(form.get('version'))
  const view = form.get('view') ?? undefined
  const command = form.get('command')
  if (command) {
    const cmd = parseCommand(command)
    if (cmd.action === 'click') return { version, view, action: cmd.ref, fields, source: '人类' }
    return { version, view, command, source: '人类' }
  }
  return { version, view, fields, source: '人类' }
}

export type Submission = { fields: unknown; action?: unknown }
export function formActions(page: Page, { fields, action }: Submission): Command[] {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) throw Error('需要 fields 对象')
  const controls = visibleControls(page)
  const actions: Command[] = []
  const button = controls.find(c => c.ref === action)
  if (action !== undefined && (!button || controlAction(button) !== 'click')) throw Error('表单操作无效')
  const values = new Map(Object.entries(fields))
  const files = new Map<string, File>()
  if (controls.some(c => c.form)) {
    if (!button) throw Error('显式表单必须指定 submit 操作')
    if (!isSubmit(page, button) && values.size) throw Error('click 不能附带表单字段')
  } else if ('cancel' in page && button === page.cancel) {
    return [{ action: 'click', ref: button.ref }]
  }
  // Use declaration order, independent of JSON key order. Omitted fields keep their values.
  for (const control of controls) {
    if (control.form !== button?.form || !control.name || !values.has(control.name) || controlAction(control) !== 'fill') continue
    const raw = values.get(control.name)
    values.delete(control.name)
    if (control.field?.type === 'file') {
      assertWritable(control)
      if (!button || !isSubmit(page, button)) throw Error('文件必须随表单提交')
      if (raw === '') continue
      if (!isFile(raw)) throw Error('文件字段必须上传文件')
      files.set(control.name, raw)
      continue
    }
    const type = control.field?.type ?? control.type
    const numeric = type === 'number' || type === 'integer' || type === 'quantity'
    if (typeof raw !== 'string' && !(numeric && typeof raw === 'number' && Number.isFinite(raw)) &&
      !(type === 'boolean' && typeof raw === 'boolean')) throw Error('表单字段无效：' + control.name)
    const value = String(raw)
    if (control.form) assertWritable(control)
    if (value === (control.value ?? '')) continue
    assertWritable(control, value)
    actions.push({ action: 'fill', ref: control.ref, value })
  }
  if (values.size) throw Error('表单字段无效：' + [...values.keys()].join('、'))
  if (button) {
    validateFiles(page, button.ref, files)
    actions.push({ action: 'click', ref: button.ref, ...(files.size && { files }) })
  }
  return actions.length ? actions : [{ action: 'read' }]
}

// Check both the original form and the one rebuilt after applying scalar edits.
export function validateFiles(page: Page, ref: number, files: ReadonlyMap<string, File> = new Map()) {
  const controls = visibleControls(page)
  const button = controls.find(c => c.ref === ref)
  const pending = new Set(files.keys())
  if (button && isSubmit(page, button)) {
    for (const c of controls) {
      if (c.form !== button.form || !c.name || c.field?.type !== 'file') continue
      const file = files.get(c.name)
      if (!file) {
        if (c.field.required && !c.disabled && !c.busy && !c.readOnly) throw Error(c.label + '为必填项')
        continue
      }
      assertWritable(c)
      const error = fileError(file, c.field)
      if (error) throw Error(c.label + '：' + error)
      pending.delete(c.name)
    }
  }
  if (pending.size) throw Error('文件不属于当前表单')
}
