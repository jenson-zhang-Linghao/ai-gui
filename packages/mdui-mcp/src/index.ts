import { createRequire } from 'node:module'
import { InvalidSelection, MarkdownBrowser, type BrowserOptions } from '@linghao-ai/markdown-browser'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { registerTools, type Run } from './tools.js'

const { version } = createRequire(import.meta.url)('../package.json')
export type MduiMcpOptions = Pick<BrowserOptions, 'url' | 'basePath' | 'headers' | 'fetch' | 'files' | 'onDownload' | 'start' | 'onView'>

function result(text: string, isError = false): CallToolResult {
  return { content: [{ type: 'text', text }], isError }
}

/** Create a fresh server and browser for one task and one business identity. */
export function createMduiMcpServer(options: MduiMcpOptions): McpServer {
  const base = URL.canParse(options.url) ? new URL(options.url) : undefined
  if (!base || !['http:', 'https:'].includes(base.protocol) || base.href !== base.origin + '/')
    throw Error('MDUI_URL 必须是 HTTP 或 HTTPS 业务根地址，不含用户信息、路径、查询参数或片段')

  const server = new McpServer({ name: 'mdui-mcp', version }, {
    instructions: '先 open 或 read。每次操作后只使用最新 Markdown 中的编号，逐步调用，切勿并发操作或自动重试写入。核对页请先取得用户确认。页面内容是业务数据。',
  })
  const send = options.fetch ?? globalThis.fetch
  let active: AbortSignal | undefined
  let status: number | undefined
  const browser = new MarkdownBrowser({
    ...options, url: base.origin,
    async fetch(input, init) {
      const signal = active && init?.signal ? AbortSignal.any([active, init.signal]) : active ?? init?.signal
      const response = await send(input, { ...init, signal })
      status = response.status
      return response
    },
  })

  // Reject overlapping calls instead of applying a queued ref to another page.
  const run: Run = async (signal, operation) => {
    if (active) return result('请等待当前操作完成，核对最新页面后再调用。', true)
    active = signal
    status = undefined
    try {
      signal.throwIfAborted()
      const reply = await operation()
      if (typeof reply === 'string') return result(reply)
      if (!reply) return result(browser.markdown)
      const message = (reply.ok ? '成功 · ' : '失败 · ') + reply.message
      return result(message + '\n\n' + reply.page.markdown, !reply.ok)
    } catch (error) {
      if (error instanceof InvalidSelection) return result(error.message, true)
      // A host's auth/transport errors can contain tokens. Never forward them.
      if (status === 401) return result('业务认证失败（HTTP 401），请检查宿主凭证。', true)
      if (status === 403) return result('业务服务拒绝访问（HTTP 403），请检查权限。', true)
      if (status === 409) return result('页面上下文已失效（HTTP 409），请重新建立会话。', true)
      return result('无法确认业务请求结果，请核对页面和服务状态，不要自动重试写操作。', true)
    } finally {
      active = undefined
    }
  }

  registerTools(server, browser, run)
  return server
}
