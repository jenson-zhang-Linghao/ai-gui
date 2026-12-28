import { createAssistantMessageEventStream, type AssistantMessage, type JsonObject, type JsonValue, type TranscriptContext } from '@earendil-works/pi-ai'
import type { StreamFn } from '@earendil-works/pi-agent-core'

export const config = { apiKey: 'test-only-dummy-key', model: 'deepseek-flash' }

export const call = (name: string, args: JsonObject) => ({ name, args })
export const operate = (...actions: JsonValue[]) => call('operate', { do: actions })
export const report = (kind: 'info' | 'ask' | 'done', text?: string) =>
  call('report', text === undefined ? { kind } : { kind, text })
type Reply = ReturnType<typeof call> | ReturnType<typeof call>[] | string

// Stand in only for provider I/O. Pi still validates, dispatches and continues.
export function scripted(plans: Reply[] | ((context: TranscriptContext, signal?: AbortSignal) => Reply | Promise<Reply>), tokens = 1): StreamFn {
  let id = 0
  return async (model, context, options) => {
    const plan = Array.isArray(plans) ? plans.shift() : await plans(context, options?.signal)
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
