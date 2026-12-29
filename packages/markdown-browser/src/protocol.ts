import { describeFile, isFile, type FileLimits } from './files.js'
export { encodeRequest, readAttachment, fileError, isFile, validFilename, maxFileBytes } from './files.js'

export const defaultBasePath = '/mdui'

/** Origin-relative HTTP mount, distinct from business page paths. */
export function normalizeBasePath(path: string = defaultBasePath) {
  if (typeof path !== 'string' || !/^\/(?:[\w-]+\/)*[\w-]+\/?$/.test(path))
    throw Error('无效的 basePath，请使用 /mdui 或 /api/mdui 这样的站内前缀')
  return path.replace(/\/$/, '')
}

// The public grammar lives in the Markdown itself. Values and choices use JSON
// string literals so that quotes, spaces and separators round-trip unchanged.
export type FormRequest = { fields: Record<string, string | number | boolean | File>; action?: number }
export type PageRequest = string | FormRequest

type Token = { form?: string; index: number; text: string; label: string; blocked: boolean }
export type MarkdownField = Token & FileLimits & {
  kind: 'field'; name: string; type: string; value: string; options?: string[]; required: boolean
  min?: string; max?: string; maxLength?: number
}
export type MarkdownLink = Token & { kind: 'click' | 'submit'; ref: number; busy: boolean }

const quoted = /"(?:[^"\\]|\\.)*"/
const assignment = new RegExp('^ ([^\\[\\]\\n]+?) = (' + quoted.source + '|[^\\s]+)')
const choices = new RegExp('^ \\(可选 (' + quoted.source + '(?: / ' + quoted.source + ')*)')
const markers = /\[([^\[\]\n]+)\]\((click|submit):([1-9]\d*)\)|\[([\p{L}_][\p{L}\p{N}_.-]*):(text|search|select|date|integer|number|enum|boolean|file)(:locked)?\]/gu

export function parseLine(line: string): (MarkdownField | MarkdownLink)[] {
  const tokens: (MarkdownField | MarkdownLink)[] = []
  for (const match of line.matchAll(markers)) {
    const [text, label, kind, id, name, type, locked] = match
    const index = match.index
    const rest = line.slice(index + text.length)
    if (kind === 'click' || kind === 'submit') {
      const busy = rest.startsWith('（处理中')
      tokens.push({ index, text, label, kind, ref: Number(id), busy, blocked: busy || rest.startsWith('（暂不可用') })
      continue
    }
    const field = assignment.exec(rest)
    if (!field) continue
    const hints = rest.slice(field[0].length).split('[', 1)[0]
    const list = choices.exec(hints)
    const options = type === 'boolean' ? ['true', 'false'] :
      list ? [...list[1].matchAll(new RegExp(quoted, 'g'))].map(m => JSON.parse(m[0])) :
      type === 'select' || type === 'enum' ? [] : undefined
    const value = field[2].startsWith('"') ? JSON.parse(field[2]) : field[2]
    tokens.push({ index, text, label: field[1], kind: 'field', name, type, value, options,
      min: /≥ ([\d.eE+-]+)/.exec(hints)?.[1], max: /≤ ([\d.eE+-]+)/.exec(hints)?.[1],
      ...(type === 'file' && {
        accept: /允许 ([^，)]+)/.exec(hints)?.[1], maxBytes: Number(/最多 (\d+) B/.exec(hints)?.[1]) || undefined,
      }),
      maxLength: Number(/最多 (\d+) 字符/.exec(hints)?.[1]) || undefined,
      required: /[（(，]必填[，)）]/.test(hints), blocked: !!locked })
  }
  return tokens
}

// Parse the compact body as a document. A single line cannot identify its owner.
export function parseForms(markdown: string) {
  const forms = new Set<string>()
  const fields = new Set<string>()
  let form: string | undefined
  let hasSubmit = false
  let unscoped = false
  const lines = markdown.split('\n').map(line => {
    if (line.trimStart().startsWith(':::')) {
      if (line === ':::') {
        if (!form) throw Error('表单结束标记没有对应的开始标记')
        if (!hasSubmit) throw Error('表单缺少 submit 操作：' + form)
        form = undefined
      } else {
        const name = /^:::form ([\p{L}_][\p{L}\p{N}_.-]*)$/u.exec(line)?.[1]
        if (!name) throw Error('表单标记格式错误')
        if (form) throw Error('表单不能嵌套')
        if (forms.has(name)) throw Error('表单名称重复：' + name)
        forms.add(name)
        form = name
        hasSubmit = false
      }
      return []
    }
    const tokens = parseLine(line)
    for (const token of tokens) {
      if (form) token.form = form
      else if (token.kind !== 'click') unscoped = true
      if (token.kind === 'submit') hasSubmit = true
      if (token.kind === 'field') {
        if (token.type === 'file' && !form) throw Error('文件字段必须放入表单')
        const key = (form ?? '') + ':' + token.name
        if (fields.has(key)) throw Error('Markdown 中存在重复的操作或字段：' + token.name)
        fields.add(key)
      }
    }
    return tokens
  })
  if (form) throw Error('表单未闭合：' + form)
  if (forms.size && unscoped) throw Error('字段和 submit 操作必须位于表单内')
  return lines
}

/** Project local edits onto parsed field values without rewriting labels, links or form boundaries. */
export function renderDraft(markdown: string, rows: ReturnType<typeof parseForms>,
  drafts: ReadonlyMap<string | undefined, FormRequest['fields']>) {
  const lines = markdown.split('\n')
  rows.forEach((tokens, i) => {
    // Offsets refer to the original line. Apply replacements from the right.
    for (let j = tokens.length - 1; j >= 0; j--) {
      const token = tokens[j]
      if (token.kind !== 'field') continue
      const edits = drafts.get(token.form)
      if (!edits || !Object.hasOwn(edits, token.name)) continue
      const line = lines[i]
      const offset = token.index + token.text.length
      const field = assignment.exec(line.slice(offset))!
      const end = offset + field[0].length
      const edit = edits[token.name]
      const value = JSON.stringify(isFile(edit) ? describeFile(edit) : edit).replace(/[\[\]<>\u2028\u2029]/g,
        c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
      lines[i] = line.slice(0, end - field[2].length) + value + line.slice(end)
    }
  })
  lines[1] += ' · 本地草稿（未提交）'
  return lines.join('\n')
}

// Reference definitions are transport data. Only the compact body goes to the model.
export type DestinationRef = {
  action: string
  params: Record<string, string>
  kind: MarkdownLink['kind']
}

const reference = /\[([^\[\]\n]+)\]\[([1-9]\d*)\]/g
const definition = /^\[([1-9]\d*)\]: action:([^\s?]+)(?:\?([^\s]+))? "(click|submit)"$/

export function parseReferences(raw: string) {
  const lines = raw.split('\n')
  const refs = new Map<number, DestinationRef>()
  const body: string[] = []
  for (const line of lines) {
    if (!/^\[\d+\]:/.test(line)) {
      body.push(line)
      continue
    }
    const match = definition.exec(line)
    if (!match) throw Error('Markdown 操作引用格式错误')
    const [, id, encoded, query, kind] = match
    const ref = Number(id)
    const action = decodeURIComponent(encoded)
    if (!Number.isSafeInteger(ref) || refs.has(ref) || !action || /[\x00-\x1f]/.test(action))
      throw Error('Markdown 操作引用无效或重复')
    const search = new URLSearchParams(query)
    const params = Object.fromEntries(search)
    if (Object.keys(params).length !== search.size) throw Error('Markdown 操作参数重复')
    refs.set(ref, { action, params, kind: kind as MarkdownLink['kind'] })
  }
  const seen = new Set<number>()
  const view = / · view=([\w-]+)$/.exec(body[1] ?? '')?.[1]
  if (view) body[1] = body[1].slice(0, -(' · view=' + view).length)
  const markdown = body.join('\n').trimEnd().replace(reference, (_, label, id) => {
    const ref = Number(id)
    const link = refs.get(ref)
    if (!link || seen.has(ref)) throw Error('Markdown 操作引用缺失或重复')
    seen.add(ref)
    return '[' + label + '](' + link.kind + ':' + id + ')'
  })
  if (seen.size !== refs.size) throw Error('Markdown 中存在未使用的操作引用')
  return { markdown, refs, view }
}

export function resolveReference(doc: Pick<ReturnType<typeof parseReferences>, 'refs'>, ref: number, kind: MarkdownLink['kind']) {
  const target = doc.refs.get(ref)
  if (!target || target.kind !== kind) throw Error('请使用当前 Markdown 中的操作编号及类型')
  return { action: target.action, params: target.params }
}
