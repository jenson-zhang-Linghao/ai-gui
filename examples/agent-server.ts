import { createServer } from 'node:http'
import { createAgentService } from './shared/agent-service'
import { createAgent } from './shared/adapters/pi-agent'

const [target = 'http://127.0.0.1:5173', portText = '5180', mode = 'commerce'] = process.argv.slice(2)
const port = Number(portText)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Agent 端口无效')
const handle = createAgentService(target, (origin, events) =>
  createAgent(origin, events, undefined, undefined, mode === 'commerce' ? '禁止擅自付款。' : ''), process.env.MDUI_BASE_PATH)
const server = createServer((req, res) => {
  handle(req, res).catch(() => {
    if (!res.headersSent) res.writeHead(500)
    res.end()
  })
})
server.listen(port, '127.0.0.1', () => {
  console.log('Agent 服务 http://127.0.0.1:' + port + ' → ' + new URL(target).origin)
})
