import { InvalidSelection, parsePage, prepare, type Document, type Selection } from './actions.js'
import type { FormRequest, MarkdownLink } from './protocol.js'

export { InvalidSelection, prepareAction, type Selection } from './actions.js'
export { parseLine, parseForms } from './protocol.js'

export type MarkdownPage = Document['page']
export type Fields = FormRequest['fields']
export type RequestTrace = {
  method: string; path: string; body?: string; bytes?: number; viewBytes?: number; status: number; version?: number
}
export type BrowserOptions = {
  url: string
  signal?: AbortSignal
  start?: { version: number; view?: string }
  onView?: (view: string) => void
  trace?: (request: RequestTrace) => void
}
export type Receipt = { ok: boolean; command: string; message: string; page: MarkdownPage }

// One instance owns one navigation history. Keep transport data out of all
// public pages, receipts and diagnostics, including JSON.stringify(browser).
export class MarkdownBrowser {
  readonly #options: BrowserOptions
  #doc?: Document
  #pending = false

  constructor(options: BrowserOptions) {
    this.#options = { ...options, start: options.start && { ...options.start } }
  }

  get page(): MarkdownPage {
    if (!this.#doc) throw new InvalidSelection('请先打开页面')
    return this.#doc.page
  }

  get markdown() { return this.page.markdown }

  async #exclusive<T>(operation: () => Promise<T>): Promise<T> {
    if (this.#pending) throw new InvalidSelection('请等待当前操作完成后再读取页面或提交')
    this.#pending = true
    try { return await operation() }
    finally { this.#pending = false }
  }

  async #request(body?: { version: number; view?: string }, expected?: number) {
    const { url, signal, trace } = this.#options
    if (typeof url !== 'string' || !URL.canParse(url)) throw Error('Agent 业务服务地址无效，请检查服务版本并重启')
    const base = new URL(url)
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.href !== base.origin + '/')
      throw Error('请输入 HTTP 或 HTTPS 业务服务根地址')
    const path = body ? '/ai/action' : '/ai/page'
    const method = body ? 'POST' : 'GET'
    const json = body && JSON.stringify(body)
    const timeout = AbortSignal.timeout(30000)
    const response = await fetch(new URL(path, base), {
      method, redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: { Accept: 'text/markdown', ...(body && { 'Content-Type': 'application/json' }) },
      body: json,
    })
    const version = Number(response.headers.get('x-page-version'))
    trace?.({ method, path, body: body?.view ? JSON.stringify({ ...body, view: '[页面上下文]' }) : json,
      bytes: json ? new TextEncoder().encode(json).length : undefined,
      viewBytes: body?.view?.length, status: response.status, version: version || undefined })
    if (response.status === 409 || (expected !== undefined && expected !== version))
      throw Error('页面已变化或任务已停止，请重新发起任务')
    if (response.headers.get('content-type')?.split(';')[0].trim() !== 'text/markdown')
      throw Error('业务接口未返回 Markdown')
    if (!response.ok && (!body || response.status !== 400)) throw Error('业务接口返回 HTTP ' + response.status)
    const text = await response.text()
    const split = body ? text.indexOf('\n\n') : -1
    if (body && (split < 0 || !text.startsWith(response.ok ? '成功 · ' : '失败 · ')))
      throw Error('无法核对操作回执')
    const doc = parsePage(body ? text.slice(split + 2) : text, version)
    signal?.throwIfAborted()
    this.#doc = doc
    return { ok: response.ok, message: body ? text.slice(5, split) : '', page: doc.page }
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
    if (reply.ok && this.#doc?.view) this.#options.onView?.(this.#doc.view)
    return { ...reply, command }
  }

  #select(selection: Selection, kind?: MarkdownLink['kind']) {
    return this.#exclusive(async () => {
      if (!this.#doc) throw new InvalidSelection('请先打开页面')
      return this.#send(prepare(this.#doc, selection, kind))
    })
  }

  click(action: number) { return this.#select({ action }, 'click') }
  back() { return this.#select({ action: 'back' }) }

  submit(action: number, fields?: Fields): Promise<Receipt>
  submit(fields: Fields): Promise<Receipt>
  submit(input: number | Fields, fields: Fields = {}) {
    return typeof input === 'number' ? this.#select({ action: input, fields }, 'submit') : this.#select({ fields: input })
  }

  /** A single model tool can dispatch either kind of link without guessing its type. */
  execute(selection: Selection) { return this.#select(selection) }
}
