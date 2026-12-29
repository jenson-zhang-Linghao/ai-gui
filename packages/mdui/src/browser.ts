import type { PageRequest } from './protocol.js'
import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import type { LabSnapshot } from './presentation.js'
import { clientOptions, type ClientInput, createPageActions, observeView, post } from './browser-session.js'

export { type ClientInput, type ClientOptions, post, createPageActions, currentView, acceptView } from './browser-session.js'
export { FrameView, ServerView } from './FrameView.js'
export type { PageView, LabSnapshot } from './presentation.js'
export { createHuman, Human, type HumanProps } from './renderers/html.js'
export { DefaultField, type HumanFieldProps, type HumanFieldRenderers, type HumanActionProps } from './renderers/fields.js'

export function useGuiSession(onError: (error: string) => void, input?: ClientInput) {
  const { fetch: request, basePath } = clientOptions(input)
  const [snapshot, setSnapshot] = useState<LabSnapshot>()
  const [connected, setConnected] = useState(false)
  const actions = useMemo(() => createPageActions({ fetch: request, basePath }), [request, basePath])
  const notify = useEffectEvent(onError)
  useEffect(() => {
    let first = true
    return observeView('events', data => {
      setSnapshot(previous => {
        const firstId = data.entries[0]?.id
        if (!previous || !firstId || data.stats.total <= 2) return data
        return { ...data, entries: [...previous.entries.filter(e => e.id < firstId), ...data.entries].slice(-100) }
      })
      setConnected(true)
      const path = window.location.pathname
      if (first && Object.hasOwn(data.routes, path) && path !== data.path && data.navigation) {
        void post('ui-action', { command: 'open("' + path + '")', version: data.version, source: '人类' }, { fetch: request, basePath })
          .catch(e => notify(e.message))
      } else if (path !== data.path) {
        window.history.replaceState(null, '', data.path + window.location.search + window.location.hash)
      }
      first = false
    }, () => setConnected(false), { fetch: request, basePath })
  }, [request, basePath])

  async function dispatch(command: PageRequest, source = '人类', version = snapshot?.version) {
    if (!version || !connected) throw Error('连接中断，正在重新连接')
    if (source !== '人类' && version !== snapshot?.version) throw Error('页面已变化，请重新读取后操作')
    return actions.send(command, { version, markdown: snapshot?.markdown }, source)
  }
  return { snapshot, connected, dispatch, idle: actions.idle }
}
