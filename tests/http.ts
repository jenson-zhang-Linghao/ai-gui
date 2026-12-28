import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import type { Middleware } from '@linghao-ai/ai-gui/server'

export function client(app: Middleware) {
  // Simulate the tab carrying its own context between independent HTTP calls.
  let view: string | undefined
  return async (url: string, body?: object | string, origin = 'http://localhost') => {
    const req = new IncomingMessage(new Socket())
    req.url = url
    req.method = body === undefined ? 'GET' : 'POST'
    req.headers = { host: 'localhost', origin, 'content-type': typeof body === 'string'
      ? 'application/x-www-form-urlencoded' : 'application/json' }
    if (view && !(typeof body === 'object' && 'view' in body))
      req.headers['x-ai-view'] = view
    if (body !== undefined) req.push(Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)))
    req.push(null)
    const res = new ServerResponse(req)
    let data = ''
    res.writeHead = ((status: number, headers: Record<string, string>) => {
      res.statusCode = status
      for (const [key, value] of Object.entries(headers)) res.setHeader(key, value)
      return res
    }) as typeof res.writeHead
    res.write = (chunk: string) => { data += chunk; return true }
    res.end = ((chunk: string) => { data += chunk; return res }) as typeof res.end
    await app(req, res, error => { throw error ?? Error('未处理的请求') })
    const headers = new Headers()
    for (const [name, value] of Object.entries(res.getHeaders())) headers.set(name, String(value))
    res.emit('close')
    if (res.statusCode === 200) view = / · view=([\w-]+)/.exec(data)?.[1] ?? /name="view" value="([\w-]+)"/.exec(data)?.[1] ?? view
    return new Response(data, { status: res.statusCode, headers })
  }
}
