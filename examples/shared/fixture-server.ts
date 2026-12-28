// Local test fixtures expose the same HTTP contract as the Vite middleware.
import { createServer } from 'node:http'
import { once } from 'node:events'
import type { Middleware } from '@linghao-ai/ai-gui/server'

export async function listen(middleware: Middleware) {
  const server = createServer((req, res) => middleware(req, res, error => {
    res.writeHead(error ? 500 : 404)
    res.end()
  }))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('本地测试服务启动失败')
  return { origin: 'http://127.0.0.1:' + address.port, close: () => {
    server.close()
    server.closeAllConnections()
  } }
}
