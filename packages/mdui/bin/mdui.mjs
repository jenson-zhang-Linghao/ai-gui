#!/usr/bin/env node
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { normalizeBasePath } from '../dist/protocol.js'
import { createModuleMiddleware } from '../dist/server.js'

const help = `用法：mdui serve <应用.mjs> [选项]

仅在 127.0.0.1 预览可信的本地 MDUI 模块。加载模块会执行其代码。
  --port <端口>       默认 4173，0 自动分配
  --base-path <路径>  默认 /mdui
  --context <文件>    传给 createApp 的 JSON 对象，默认 {}
  -h, --help          显示帮助`

async function readContext(file) {
  const text = await readFile(file, 'utf8')
  let context
  try { context = JSON.parse(text) } catch { throw Error('--context 文件不是有效的 JSON') }
  if (!context || typeof context !== 'object' || Array.isArray(context))
    throw Error('--context 文件需要包含 JSON 对象')
  return context
}

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      port: { type: 'string' },
      'base-path': { type: 'string' },
      context: { type: 'string' },
    },
  })
  if (values.help) return console.log(help)
  const [command, file] = positionals
  if (command !== 'serve' || positionals.length !== 2 || !file.endsWith('.mjs')) throw Error(help)
  const port = values.port ?? process.env.PORT ?? '4173'
  if (!/^\d+$/.test(port) || Number(port) > 65535) throw Error('--port 必须是 0 到 65535 的整数')
  const basePath = normalizeBasePath(values['base-path'] ?? process.env.MDUI_BASE_PATH)
  const context = values.context === undefined ? {} : await readContext(values.context)
  const { default: mod } = await import(pathToFileURL(file).href)
  const middleware = createModuleMiddleware(mod, { context, basePath })
  const server = createServer((req, res) => {
    if (req.url === '/') {
      res.writeHead(302, { Location: basePath + '/page' })
      return res.end()
    }
    middleware(req, res, error => {
      if (error) console.error(error)
      res.writeHead(error ? 500 : 404, { 'Content-Type': 'text/plain; charset=utf-8' })
      res.end(error ? '请求失败，请检查服务端日志' : '未找到页面')
    })
  })
  server.listen(Number(port), '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port + basePath
  console.log(`${mod.name} (${mod.code}@${mod.version})\nGET  ${url}/page\nPOST ${url}/action`)
}

main().catch(error => {
  console.error('mdui:', error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
