import { randomUUID } from 'node:crypto'
import type { ServerResponse } from 'node:http'
export type ClientRenderer = (version: number, baseVersion?: number) => Promise<string>

// One active task per session, one pending observation per task.
export function createRenderChannel() {
  const clients = new Map<string, ServerResponse>()
  let pending: { request: string; version: number; complete: (text?: string) => void } | undefined
  function attach(stream: ServerResponse, data: string) {
    const id = randomUUID()
    clients.set(id, stream)
    stream.on('close', () => clients.delete(id))
    stream.write('event: connected\ndata: ' + id + '\n\n' + data)
  }
  function renderer(id: string): ClientRenderer | undefined {
    const stream = clients.get(id)
    if (!stream) return
    return (version, baseVersion) => new Promise((resolve, reject) => {
      if (stream.destroyed) return reject(Error('客户端已断开'))
      pending?.complete()
      const request = randomUUID()
      function complete(text?: string) {
        if (pending?.request !== request) return
        pending = undefined
        clearTimeout(timer)
        stream!.off('close', disconnected)
        if (text === undefined) reject(Error('未收到客户端 Markdown'))
        else resolve(text)
      }
      const disconnected = () => complete()
      const timer = setTimeout(disconnected, 5000)
      pending = { request, version, complete }
      stream.once('close', disconnected)
      stream.write('event: render\ndata: ' + JSON.stringify({ request, version, baseVersion }) + '\n\n')
    })
  }
  function receive(request: string, version: number, markdown: string) {
    if (!pending || pending.request !== request || pending.version !== version || typeof markdown !== 'string') return false
    pending.complete(markdown)
    return true
  }
  return { clients, renderer, attach, receive }
}
