import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { pathToFileURL } from 'node:url'
import { mount } from '../crm/host.mjs'
import crm from '../crm/dist/ai/crm.mjs'

const assets = new URL('./dist/', import.meta.url)

export async function startDemo(hostPort = 0, appPort = 0) {
  const middleware = mount(crm)
  const servers = []
  const origins = {}
  function close() {
    for (const server of servers) {
      server.close()
      server.closeAllConnections()
    }
  }
  async function listen(name, port) {
    const host = name === 'host'
    const server = createServer((req, res) => {
      const fail = error => { res.writeHead(error ? 500 : 404); res.end() }
      async function serve() {
        if (req.method !== 'GET') return fail()
        if (req.url === '/favicon.ico') return res.writeHead(204).end()
        const peer = origins[host ? 'app' : 'host']
        if (req.url === '/') {
          const page = await readFile(new URL(name + '.html', assets), 'utf8')
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; " +
              (host ? "frame-ancestors 'none'; frame-src " : 'frame-ancestors ') + peer,
          })
          return res.end(page.replaceAll('__PEER_ORIGIN__', peer))
        }
        if (!/^\/assets\/[\w.-]+\.(js|css)$/.test(req.url)) return fail()
        const bytes = await readFile(new URL(req.url.slice(1), assets))
        res.writeHead(200, { 'Content-Type': req.url.endsWith('.js') ? 'text/javascript' : 'text/css' })
        res.end(bytes)
      }
      if (host && req.url.startsWith('/ai/crm/')) middleware(req, res, fail)
      else serve().catch(fail)
    })
    servers.push(server)
    server.listen(port, '127.0.0.1')
    await once(server, 'listening')
    origins[name] = 'http://127.0.0.1:' + server.address().port
  }
  try {
    await listen('app', appPort)
    await listen('host', hostPort)
    return { ...origins, close }
  } catch (error) {
    close()
    throw error
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const demo = await startDemo(5210, 5211)
  console.log('宿主', demo.host, '\n第三方 CRM iframe', demo.app)
}
