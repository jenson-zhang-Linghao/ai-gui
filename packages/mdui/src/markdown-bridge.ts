import type { MarkdownBrowser, MarkdownPage, Receipt } from '@linghao-ai/markdown-browser'
import type { BridgeData, HostBridge } from './bridge.js'

type Operation<T> = (browser: MarkdownBrowser) => T | Promise<T>
export type MarkdownBridgeOptions = {
  /** Only explicitly projected data crosses the iframe boundary. */
  project?: (page: MarkdownPage) => BridgeData
  /** Local capabilities, never dynamically dispatch a method supplied by a frame. */
  actions?: Record<string, (browser: MarkdownBrowser, data: BridgeData) => Promise<Receipt | string> | void>
  onError: (error: Error) => void
}

/** Serialize human and agent operations against the same MarkdownBrowser. */
export function connectMarkdownBrowser(host: HostBridge, browser: MarkdownBrowser, options: MarkdownBridgeOptions) {
  let queue = Promise.resolve()
  let disposed = false
  let generation = 0
  const offReady = host.on('ready', () => { generation++ })
  function report(error: unknown) { options.onError(error instanceof Error ? error : Error(String(error))) }

  async function sync() {
    const page = browser.page
    const data = options.project?.(page)
    await host.sync({ path: page.path, title: page.title, version: page.version, ...(data && { data }) })
  }

  function run<T>(operation: Operation<T>) {
    const result = queue.then(async () => {
      if (disposed) throw Error('Markdown Bridge 已断开')
      const value = await operation(browser)
      // An iframe timeout must never turn a successful business write into a retry.
      if (!disposed) await sync().catch(report)
      return value
    })
    queue = result.then(() => {}, () => {})
    return result
  }

  const offAction = host.on('action', ({ action, version, data }) => {
    const { actions } = options
    if (!actions || !Object.hasOwn(actions, action)) return report(Error('未授权的 iframe 操作 ' + action))
    const source = generation
    void run(async current => {
      if (source !== generation) throw Error('iframe 已重新加载')
      // Check after earlier queued actions have advanced the page.
      if (version !== current.page.version) throw Error('iframe 页面已过期，请重新同步')
      const result = await actions[action](current, data ?? {})
      if (result && typeof result !== 'string' && !result.ok) report(Error(result.message))
    }).catch(report)
  })
  const offDestroy = host.on('destroy', dispose)
  function dispose() {
    disposed = true
    offReady()
    offAction()
    offDestroy()
  }
  return { run, sync: () => run(() => {}), dispose }
}
