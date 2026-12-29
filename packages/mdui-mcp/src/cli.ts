#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { createMduiMcpServer } from './index.js'

async function main() {
  const { MDUI_URL: url, MDUI_BASE_PATH: basePath, MDUI_TOKEN: token } = process.env
  if (!url) throw Error('请设置 MDUI_URL')
  if (token !== undefined && !/^[\x21-\x7e]+$/.test(token))
    throw Error('MDUI_TOKEN 必须是非空令牌，不含空白字符')
  const server = createMduiMcpServer({ url, basePath, headers: token ? { Authorization: 'Bearer ' + token } : undefined })
  process.stdin.once('end', () => { void server.close() })
  await server.connect(new StdioServerTransport())
}

main().catch(error => {
  // stdout belongs exclusively to the MCP transport.
  const message = error instanceof Error ? error.message : ''
  if (message.startsWith('无效的 basePath')) console.error('请检查 MDUI_BASE_PATH')
  else if (/^(请设置 MDUI_URL|MDUI_URL |MDUI_TOKEN )/.test(message)) console.error(message)
  else console.error('mdui-mcp 启动失败，请检查业务服务配置')
  process.exitCode = 1
})
