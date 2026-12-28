import { parseLine } from '@linghao-ai/ai-gui/protocol'
import { createAssistantMessageEventStream, type AssistantMessage, type JsonObject, type TranscriptContext } from '@earendil-works/pi-ai'
import type { StreamFn } from '@earendil-works/pi-agent-core'

export const config = { apiKey: 'test-only-dummy-key', model: 'deepseek-flash' }

export const call = (name: string, args: JsonObject) => ({ name, args })
// Scripted model reads only the current Markdown, just like a remote model.
export const click = (selector: number | string, done = false) => (context: TranscriptContext) => {
  const message = context.messages.at(-1)
  if (message?.role !== 'user' || typeof message.content !== 'string') throw Error('缺少 Markdown')
  const [row, label] = String(selector).includes('/') ? String(selector).split('/') : ['', String(selector)]
  const page = message.content.slice(message.content.indexOf('\n# ') + 1)
  const matches = page.split('\n').filter(line => line.includes(row)).flatMap(parseLine)
    .filter(t => t.kind === 'click' && t.label === label)
  const target = matches[0]
  if (typeof selector === 'number') return call('submit', { action: selector, done })
  if (matches.length !== 1 || target?.kind !== 'click') throw Error('没有唯一匹配的链接 ' + selector)
  return call('submit', { action: target.ref, done })
}
export const report = (kind: 'info' | 'ask' | 'done', text?: string) =>
  call('report', text === undefined ? { kind } : { kind, text })
type Reply = ReturnType<typeof call> | ReturnType<typeof call>[] | string

// Stand in only for provider I/O. Pi still validates, dispatches and continues.
export function scripted(plans: (Reply | ((context: TranscriptContext) => Reply))[] | ((context: TranscriptContext, signal?: AbortSignal) => Reply | Promise<Reply>), tokens = 1): StreamFn {
  let id = 0
  return async (model, context, options) => {
    const step = Array.isArray(plans) ? plans.shift() : await plans(context, options?.signal)
    const plan = typeof step === 'function' ? step(context) : step
    if (!plan) throw Error('Missing scripted Pi response')
    const message: AssistantMessage = {
      role: 'assistant', provider: model.provider, model: model.id, api: model.api,
      timestamp: Date.now(), stopReason: typeof plan === 'string' ? 'stop' : 'toolUse',
      content: typeof plan === 'string' ? [{ type: 'text', text: plan }] :
        (Array.isArray(plan) ? plan : [plan]).map(p => ({
          type: 'toolCall', id: 'tool-' + ++id, name: p.name, arguments: p.args,
        })),
      usage: { totalTokens: tokens, input: tokens - 1, output: 1, cacheRead: 0, cacheWrite: 0,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
    }
    const stream = createAssistantMessageEventStream()
    stream.push({ type: 'start', partial: message })
    stream.push({ type: 'done', reason: typeof plan === 'string' ? 'stop' : 'toolUse', message })
    return stream
  }
}
