import type { MarkdownBrowser, Receipt } from '@linghao-ai/markdown-browser'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'

const ref = z.int().positive()
const name = z.string().min(1)
const form = name.optional().describe('表单名，同名字段分属不同表单时必填')
const value = z.union([z.string(), z.number(), z.boolean()])
const fields = z.record(name, value).optional().describe('业务字段名到值的映射，文件只能填宿主授权或当前会话中的文件引用')
export type Run = (signal: AbortSignal, operation: () => Promise<string | Receipt> | void) => Promise<CallToolResult>

export function registerTools(server: McpServer, browser: MarkdownBrowser, run: Run) {
  server.registerTool('open', {
    description: '打开当前业务系统内的页面。省略 path 打开首页，返回可操作的 Markdown。',
    inputSchema: z.strictObject({ path: z.string().regex(/^\/(?!\/)[\w/-]*$/).optional() }),
  }, ({ path }, { signal }) => run(signal, () => browser.open(path)))

  server.registerTool('read', {
    description: '重读当前页面，首次调用读取首页。其他操作已返回页面时无需重复读取。',
    inputSchema: z.strictObject({}),
    annotations: { readOnlyHint: true },
  }, (_, { signal }) => run(signal, () => browser.read()))

  server.registerTool('click', {
    description: '执行当前页的 click:N 链接，ref 传 N。可能写入业务数据，确认操作须先获得授权。',
    inputSchema: z.strictObject({ ref }),
  }, ({ ref }, { signal }) => run(signal, () => browser.click(ref)))

  server.registerTool('submit', {
    description: '一次提交当前表单。submit:N 传 ref=N，fields 覆盖同名草稿。仅独立筛选字段可省略 ref。',
    inputSchema: z.strictObject({ ref: ref.optional(), fields }),
  }, ({ ref, fields }, { signal }) => run(signal, () =>
    ref === undefined ? browser.submit(fields) : browser.submit(ref, fields)))

  server.registerTool('back', {
    description: '仅在当前页面声明 back() 时返回上级页面。',
    inputSchema: z.strictObject({}),
  }, (_, { signal }) => run(signal, () => browser.back()))

  server.registerTool('fill', {
    description: '按业务字段名填写本地草稿。文件使用当前会话的文件引用。最后用 submit 提交。',
    inputSchema: z.strictObject({ name, value, form }),
  }, ({ name, value, form }, { signal }) => run(signal, () => browser.fill(name, value, form)))

  server.registerTool('select', {
    description: '在本地草稿中选择 select 或 enum 声明的选项，最后用 submit 提交。',
    inputSchema: z.strictObject({ name, value: z.string(), form }),
  }, ({ name, value, form }, { signal }) => run(signal, () => browser.select(name, value, form)))

  server.registerTool('clear', {
    description: '在本地草稿中将指定字段置空，最后用 submit 提交。',
    inputSchema: z.strictObject({ name, form }),
  }, ({ name, form }, { signal }) => run(signal, () => browser.clear(name, form)))

  server.registerTool('reset', {
    description: '撤销指定表单的本地草稿。省略 form 撤销当前页面全部草稿。',
    inputSchema: z.strictObject({ form }),
  }, ({ form }, { signal }) => run(signal, () => browser.reset(form)))
}
