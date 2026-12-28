import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { Snapshot } from './model.js'
import type { MarkdownRenderer } from './renderers/markdown.js'
import { browserRenderer } from './browser-mdx.js'
import { createPageActions, post } from './browser-session.js'

export { post, createPageActions } from './browser-session.js'
export { FrameView } from './FrameView.js'
export { browserRenderer }
export type { PageView } from './browser-session.js'
export { createHuman, Human, type HumanProps } from './renderers/html.js'

type Manifest = { knownPath: (path: string) => boolean; markdown: MarkdownRenderer }

export function useGuiSession(manifest: Manifest, mode: 'server' | 'client', onError: (error: string) => void) {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [connected, setConnected] = useState(false)
  const clientId = useRef<string | undefined>(undefined)
  const [actions] = useState(createPageActions)
  const notify = useEffectEvent(onError)
  useEffect(() => {
    setConnected(false)
    const stream = new EventSource('/ai/events?render=' + mode)
    const local = mode === 'client' ? browserRenderer(stream, notify, manifest.markdown) : undefined
    let first = true
    stream.onmessage = e => {
      const raw = JSON.parse(e.data)
      const data: Snapshot = local ? local.render(raw) : raw
      clientId.current = local?.id()
      setSnapshot(data)
      setConnected(true)
      const path = window.location.pathname
      const activePath = data.page.path
      if (first && manifest.knownPath(path) && path !== activePath && !data.agent?.running && data.page.navigation) {
        void post('ui-action', { command: 'open("' + path + '")', version: data.version, source: '人类' })
          .catch(e => notify(e.message))
      } else if (path !== activePath) {
        window.history.replaceState(null, '', activePath + window.location.search + window.location.hash)
      }
      first = false
    }
    stream.onerror = () => setConnected(false)
    return () => stream.close()
  }, [mode, manifest])

  async function dispatch(command: string, source = '人类') {
    if (!snapshot || !connected) throw Error('连接中断，正在重新连接')
    return actions.send(command, snapshot, source)
  }
  return { snapshot, connected, clientId, dispatch, idle: actions.idle }
}
export { DefaultField, type HumanFieldProps, type HumanFieldRenderers, type HumanActionProps } from './renderers/fields.js'
