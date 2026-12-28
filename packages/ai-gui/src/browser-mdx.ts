import type { Snapshot } from './model.js'
import type { MarkdownRenderer } from './renderers/markdown.js'
import { post } from './browser-session.js'

export function browserRenderer(stream: EventSource, notify: (error: string) => void, markdown: MarkdownRenderer) {
  let current: Snapshot | undefined
  let client = ''
  // Only keep versions actually used in model calls.
  const seen = new Map<number, string>()
  stream.addEventListener('connected', e => { client = e.data })
  stream.addEventListener('render', e => {
    const { request, version, baseVersion } = JSON.parse(e.data)
    if (!current || current.version !== version) return
    const base = seen.get(baseVersion)
    const text = base ? markdown(current.page, version, base) : current.markdown
    seen.set(version, current.markdown)
    if (seen.size > 32) seen.delete(seen.keys().next().value!)
    void post('render', { request, version, markdown: text }).catch(err => notify(err.message))
  })
  return {
    id: () => client,
    render(data: Omit<Snapshot, 'markdown'>) {
      const text = current?.version === data.version ? current.markdown : markdown(data.page, data.version)
      current = { ...data, markdown: text }
      return current
    },
  }
}
