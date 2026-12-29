import { describeFile, encodeRequest, isFile, readAttachment } from './files.js'
import { checkValue, InvalidSelection, parsePage, prepare, type Document, type Selection } from './actions.js'
import { normalizeBasePath, renderDraft, type FormRequest, type MarkdownLink } from './protocol.js'

export { InvalidSelection, prepareAction, type Selection } from './actions.js'
export { parseLine, parseForms } from './protocol.js'

export type MarkdownPage = Document['page']
export type Fields = FormRequest['fields']
export type RequestTrace = {
  method: string; path: string; body?: string; bytes?: number; viewBytes?: number; status: number; version?: number
}
export type BrowserOptions = {
  url: string
  basePath?: string
  /** Copied at construction. MDSP manages Accept and Content-Type. */
  headers?: HeadersInit
  /** Native Fetch-compatible transport, scoped to this browser instance. */
  fetch?: typeof fetch
  signal?: AbortSignal
  files?: ReadonlyMap<string, File>
  onDownload?: (file: File, info: Download) => void
  start?: { version: number; view?: string }
  onView?: (view: string) => void
  trace?: (request: RequestTrace) => void
}
export type Download = { ref: string; name: string; size: number; type: string }
export type Receipt = { download?: Download; ok: boolean; command: string; message: string; page: MarkdownPage }

// One instance owns one navigation history. Keep transport data out of all
// public pages, receipts and diagnostics, including JSON.stringify(browser).
export class MarkdownBrowser {
  readonly #options: BrowserOptions
  #doc?: Document
  #pending = false
  readonly #drafts = new Map<string | undefined, Fields>()
  #preview?: MarkdownPage
  readonly #files: Map<string, File>
  #sequence = 0

  constructor(options: BrowserOptions) {
    this.#files = new Map(options.files)
    let headers: Headers
    // Some Fetch implementations include the rejected header value in the exception.
    try { headers = new Headers(options.headers) }
    catch { throw new TypeError('MarkdownBrowser 请求头格式无效') }
    this.#options = { ...options, basePath: normalizeBasePath(options.basePath), headers, start: options.start && { ...options.start } }
  }

  /** Resolve only files explicitly granted by the host or received by this browser. */
  getFile(ref: string) { return this.#files.get(ref) }

  #value(type: string, value: Fields[string]) {
    if (type !== 'file' || typeof value !== 'string' || !value) return value
    const file = this.getFile(value)
    if (!file) throw new InvalidSelection('文件引用未授权或已失效')
    return file
  }

  get page(): MarkdownPage {
    if (!this.#doc) throw new InvalidSelection('请先打开页面')
    const { page, rows } = this.#doc
    if (!this.#drafts.size) return page
    return this.#preview ??= Object.freeze({ ...page, markdown: renderDraft(page.markdown, rows, this.#drafts) })
  }

  get markdown() { return this.page.markdown }

  #editable() {
    if (!this.#doc) throw new InvalidSelection('请先打开页面')
    if (this.#pending) throw new InvalidSelection('请等待当前操作完成后再编辑')
    return this.#doc
  }

  #edit(method: 'fill' | 'select' | 'clear', name: string, value: Fields[string], form?: string) {
    const matches = this.#editable().fields.filter(f => f.name === name && (form === undefined || f.form === form))
    if (matches.length > 1) throw new InvalidSelection('字段 ' + name + ' 属于多个表单，请指定表单名')
    const field = matches[0]
    if (!field || field.blocked) throw new InvalidSelection('当前表单中没有可填写的字段 ' + name)
    const choice = field.type === 'select' || field.type === 'enum'
    if (method === 'select' && (!choice || typeof value !== 'string'))
      throw new InvalidSelection('select 只能用于下拉或枚举字段，请提供选项文本')
    if (method === 'fill' && choice) throw new InvalidSelection('请使用 select 选择 ' + name + ' 的选项')
    value = this.#value(field.type, value)
    checkValue(field, value)
    this.#drafts.set(field.form, { ...this.#drafts.get(field.form), [name]: value })
    this.#preview = undefined
  }

  /** Synchronous local edits. Supply the form name for ambiguous business keys. */
  fill(name: string, value: Fields[string], form?: string) { this.#edit('fill', name, value, form) }
  select(name: string, value: string, form?: string) { this.#edit('select', name, value, form) }
  clear(name: string, form?: string) { this.#edit('clear', name, '', form) }

  /** Restore the server values for one form, or all local edits on this page. */
  reset(form?: string) {
    const doc = this.#editable()
    if (form === undefined) this.#drafts.clear()
    else {
      if (!doc.links.some(link => link.form === form)) throw new InvalidSelection('当前页面没有表单 ' + form)
      this.#drafts.delete(form)
    }
    this.#preview = undefined
  }

  async #exclusive<T>(operation: () => Promise<T>): Promise<T> {
    if (this.#pending) throw new InvalidSelection('请等待当前操作完成后再读取页面或提交')
    this.#pending = true
    try { return await operation() }
    finally { this.#pending = false }
  }

  async #request(body?: { version: number; view?: string }, expected?: number) {
    const { url, signal, trace, fetch: send = globalThis.fetch } = this.#options
    if (typeof url !== 'string' || !URL.canParse(url)) throw Error('Agent 业务服务地址无效，请检查服务版本并重启')
    const base = new URL(url)
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.href !== base.origin + '/')
      throw Error('请输入 HTTP 或 HTTPS 业务服务根地址')
    const path = this.#options.basePath + (body ? '/action' : '/page')
    const method = body ? 'POST' : 'GET'
    const payload = body && encodeRequest(body)
    const json = typeof payload === 'string' ? payload : undefined
    const timeout = AbortSignal.timeout(30000)
    // Give each request its own headers. Fetch supplies the boundary for FormData.
    const headers = new Headers(this.#options.headers)
    headers.set('Accept', 'text/markdown')
    if (json) headers.set('Content-Type', 'application/json')
    else headers.delete('Content-Type')
    const response = await send(new URL(path, base), {
      method, credentials: 'omit', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers, body: payload,
    })
    const version = Number(response.headers.get('x-page-version'))
    trace?.({ method, path, body: body?.view ? JSON.stringify({ ...body, view: '[页面上下文]' }, (_, v) => isFile(v) ? '[文件]' : v) : json,
      bytes: json ? new TextEncoder().encode(json).length : undefined,
      viewBytes: body?.view?.length, status: response.status, version: version || undefined })
    // Authentication gateways may respond without an MDL document or page version.
    if (response.status === 401) throw Error('业务服务认证失败（HTTP 401），请检查登录凭证')
    if (response.status === 403) throw Error('业务服务拒绝访问（HTTP 403），请检查访问权限')
    if (response.status === 409 || (expected !== undefined && expected !== version))
      throw Error('页面已变化或任务已停止，请重新发起任务')
    if (/^attachment(?:;|$)/i.test(response.headers.get('content-disposition') ?? '')) {
      if (!body || !('action' in body) || !this.#doc || version !== this.page.version || response.status !== 200)
        throw Error('下载响应与当前操作或页面版本不匹配')
      const file = await readAttachment(response)
      if (file) {
        signal?.throwIfAborted()
        let ref: string
        do { ref = 'file_' + ++this.#sequence } while (this.#files.has(ref))
        const download = { ref, name: file.name, size: file.size, type: file.type }
        this.#files.set(ref, file)
        await this.#options.onDownload?.(file, download)
        return { ok: true, message: '已下载 ' + describeFile(file) + ' · 文件引用 ' + ref, download, page: this.page }
      }
    }
    if (response.headers.get('content-type')?.split(';')[0].trim() !== 'text/markdown')
      throw Error('业务接口未返回 Markdown')
    if (!response.ok && (!body || response.status !== 400)) throw Error('业务接口返回 HTTP ' + response.status)
    const text = await response.text()
    const split = body ? text.indexOf('\n\n') : -1
    if (body && (split < 0 || !text.startsWith(response.ok ? '成功 · ' : '失败 · ')))
      throw Error('无法核对操作回执')
    const doc = parsePage(body ? text.slice(split + 2) : text, version)
    signal?.throwIfAborted()
    // A failed validation or refresh can return the same page with a fresh view.
    // Never carry edits across a successful action or into a different document.
    const changed = this.#doc?.page.markdown !== doc.page.markdown
    if (changed || (response.ok && body && !('command' in body && body.command === 'read()')))
      this.#drafts.clear()
    this.#preview = undefined
    this.#doc = doc
    return { ok: response.ok, message: body ? text.slice(5, split) : '', page: this.page }
  }

  async #read() {
    const start = this.#doc ? { version: this.page.version, view: this.#doc.view } : this.#options.start
    const body = start?.view ? { version: start.version, view: start.view, command: 'read()' } : undefined
    const reply = await this.#request(body, start?.version)
    if (!reply.ok) throw Error(reply.message)
    return this.markdown
  }

  /** Read or refresh this page. Use .markdown for a local read without HTTP. */
  read() { return this.#exclusive(() => this.#read()) }

  open(path = '/') {
    return this.#exclusive(async () => {
      if (!/^\/[\w/-]*$/.test(path)) throw new InvalidSelection('请输入业务服务内的页面路径')
      if (!this.#doc) await this.#read()
      if (this.page.path !== path) {
        const command = 'open(' + JSON.stringify(path) + ')'
        const body = { version: this.page.version, view: this.#doc?.view, command }
        const reply = await this.#send({ body, command })
        if (!reply.ok) throw new InvalidSelection(reply.message)
      }
      return this.markdown
    })
  }

  async #send({ body, command }: ReturnType<typeof prepare>): Promise<Receipt> {
    const reply = await this.#request(body)
    if (reply.ok && !('download' in reply) && this.#doc?.view) this.#options.onView?.(this.#doc.view)
    return { ...reply, command }
  }

  #select(selection: Selection, kind?: MarkdownLink['kind']) {
    return this.#exclusive(async () => {
      if (!this.#doc) throw new InvalidSelection('请先打开页面')
      const doc = this.#doc
      const link = doc.links.find(t => t.ref === selection.action)
      if (link?.kind === 'submit' && selection.fields && !Array.isArray(selection.fields) && typeof selection.fields === 'object') {
        const fields = { ...selection.fields }
        for (const field of doc.fields) {
          if (field.type === 'file' && field.form === link.form && Object.hasOwn(fields, field.name))
            fields[field.name] = this.#value(field.type, fields[field.name])
        }
        selection = { ...selection, fields }
      }
      return this.#send(prepare(doc, selection, kind, this.#drafts))
    })
  }

  click(action: number) { return this.#select({ action }, 'click') }
  back() { return this.#select({ action: 'back' }) }

  submit(action: number, fields?: Fields): Promise<Receipt>
  submit(fields?: Fields): Promise<Receipt>
  submit(input: number | Fields = {}, fields: Fields = {}) {
    return typeof input === 'number' ? this.#select({ action: input, fields }, 'submit') : this.#select({ fields: input })
  }

  /** A single model tool can dispatch either kind of link without guessing its type. */
  execute(selection: Selection) { return this.#select(selection) }
}
