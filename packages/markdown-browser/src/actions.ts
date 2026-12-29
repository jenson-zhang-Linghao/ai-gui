import { fileError, isFile } from './files.js'
import { parseForms, parseReferences, resolveReference, type FormRequest, type MarkdownField, type MarkdownLink, type PageRequest } from './protocol.js'

export type Selection = { action?: number | 'back'; fields?: FormRequest['fields'] }
export type Document = ReturnType<typeof parsePage>

export function parsePage(raw: string, version: number) {
  const { markdown, refs, view } = parseReferences(raw)
  const lines = markdown.split('\n')
  const location = lines[1] ?? ''
  const v = /^\/[^ ]* · v(\d+)(?: · |$)/.exec(location)
  if (!lines[0].startsWith('# ') || !v || !Number.isSafeInteger(version) || version < 1)
    throw Error('Markdown 页面版本无效')
  if (Number(v[1]) !== version) throw Error('页面已变化，请重新读取后操作')
  if (location.includes(' · view=')) throw Error('Markdown 页面上下文格式错误')
  const rows = parseForms(markdown)
  const tokens = rows.flat()
  const links = tokens.filter((t): t is MarkdownLink => t.kind !== 'field')
  if (links.length !== refs.size || links.some(link => refs.get(link.ref)?.kind !== link.kind))
    throw Error('Markdown 中存在未定义的操作')
  const fields = tokens.filter(t => t.kind === 'field')
  if (new Set(links.map(t => t.ref)).size !== links.length)
    throw Error('Markdown 中存在重复的操作或字段')
  const match = / · 核对（确认=(\d+)，返回=(\d+)）$/.exec(location)
  const review = match ? { submit: Number(match[1]), back: Number(match[2]) } : undefined
  if (review && (review.submit === review.back || !Object.values(review).every(id =>
    links.some(t => t.ref === id && t.kind === 'click')))) throw Error('核对页缺少确认或返回链接')
  const back = lines.some(line => line.startsWith('导航 ') && line.includes('  back() 返回'))
  const page = Object.freeze({ markdown, version, title: lines[0].slice(2), path: location.split(' · ')[0],
    review: review && Object.freeze(review) })
  return { page, refs, view, links, fields, rows, back }
}

// Resolve only literal links and field names in the current document. No name
// matching against server controls, guessed paths, or multi-page action lists.
export class InvalidSelection extends Error {}
export function checkValue(field: MarkdownField, input: FormRequest['fields'][string]) {
  if (field.type === 'file') {
    if (input === '') return
    if (!isFile(input)) throw new InvalidSelection('请提供授权的文件或文件引用')
    const error = fileError(input, field)
    if (error) throw new InvalidSelection(field.label + '：' + error)
    return
  }
  if (typeof input !== 'string' && typeof input !== 'boolean' && !Number.isFinite(input))
    throw new InvalidSelection('请用字符串、数字或布尔值填写表单')
  const value = String(input)
  if (value !== field.value && field.options && (value || field.required || field.type === 'select') &&
    !field.options.includes(value)) throw new InvalidSelection('请使用 ' + field.name + ' 的可选值')
}

function encode(doc: Document, { action, fields }: Selection, kind?: MarkdownLink['kind']) {
  const names = Object.keys(fields ?? {})
  if (kind && doc.refs.get(Number(action))?.kind !== kind)
    throw new InvalidSelection('请使用当前页面的 ' + kind + ' 编号')
  if (action === 'back') {
    if (!doc.back || names.length) throw new InvalidSelection('当前页面没有 back() 操作')
    return { command: 'back()' }
  }
  const link = doc.links.find(t => t.ref === action)
  if (action !== undefined && !link) throw new InvalidSelection('请使用当前 Markdown 中的操作编号')
  if (link?.blocked && !(link.kind === 'submit' && names.length && !link.busy)) throw new InvalidSelection('当前操作不可用')
  if (link?.kind === 'click') {
    if (fields !== undefined) throw new InvalidSelection('click 链接不能附带字段')
    return resolveReference(doc, link.ref, 'click')
  }
  if (!link && !names.length) throw new InvalidSelection('请指定操作或填写业务字段')
  for (const name of names) {
    const field = doc.fields.find(t => t.form === link?.form && t.name === name && !t.blocked)
    if (!field && doc.fields.some(t => t.name === name && t.form !== link?.form))
      throw new InvalidSelection('字段 ' + name + ' 不属于当前表单，请使用所属表单的 submit 编号')
    if (!field) throw new InvalidSelection('当前 Markdown 中没有可填写的字段 ' + name)
    if (!link && doc.links.some(t => t.kind === 'submit') && field.type !== 'search')
      throw new InvalidSelection('请将所有修改与当前表单的 submit 编号一起提交')
    if (field.type === 'file' && !link) throw new InvalidSelection('文件必须随表单提交')
    checkValue(field, fields![name])
  }
  const missing = link && doc.fields.find(t => t.form === link.form && t.type === 'file' &&
    t.required && !t.blocked && !isFile(fields?.[t.name]))
  if (missing) throw new InvalidSelection(missing.label + '为必填项')
  return { ...(link && resolveReference(doc, link.ref, 'submit')), fields: fields ?? {} }
}

export function prepare(doc: Document, { action, fields }: Selection, kind?: MarkdownLink['kind'],
  drafts?: ReadonlyMap<string | undefined, FormRequest['fields']>) {
  if (fields !== undefined && (!fields || typeof fields !== 'object' || Array.isArray(fields)))
    throw new InvalidSelection('请用业务字段名和字符串、数字或布尔值填写表单')
  if (drafts?.size) {
    const link = doc.links.find(t => t.ref === action)
    if (link?.kind === 'submit' || action === undefined) {
      const edits = drafts.get(link?.form)
      if (edits) fields = { ...edits, ...fields }
    }
  }
  const input = encode(doc, { action, fields }, kind)
  const command = action === 'back' ? 'back()' :
    action && doc.refs.get(action)?.kind === 'click' ? 'click(' + action + ')' :
    'submit(' + JSON.stringify({ action, fields: fields ?? {} }, (_, v) => isFile(v) ? '[文件]' : v) + ')'
  return { command, body: { version: doc.page.version, view: doc.view, ...input } }
}

// For hosts that already own the HTTP transport and the raw Markdown snapshot.
export function prepareAction(markdown: string, version: number, request: PageRequest) {
  const doc = parsePage(markdown, version)
  if (typeof request !== 'string') return prepare(doc, request, request.action === undefined ? undefined : 'submit').body
  const click = /^click\((\d+)\)$/.exec(request.trim())
  if (click) return prepare(doc, { action: Number(click[1]) }, 'click').body
  return { version, view: doc.view, command: request }
}
