import React, { useEffect, useState } from 'react'
import { createPageActions, type PageView } from './browser-session.js'
import { Human as DefaultHuman } from './renderers/html.js'

export function FrameView({ Human = DefaultHuman }: { Human?: typeof DefaultHuman }) {
  const [view, setView] = useState<PageView>()
  const [connected, setConnected] = useState(false)
  const [message, setMessage] = useState('')
  const [actions] = useState(createPageActions)

  useEffect(() => {
    const stream = new EventSource('/ai/view-events')
    stream.onmessage = event => {
      setView(JSON.parse(event.data) as PageView)
      setConnected(true)
    }
    stream.onerror = () => setConnected(false)
    return () => stream.close()
  }, [])

  async function send(command: string) {
    if (!connected || !view) {
      setMessage('子页正在重新连接')
      return
    }
    setMessage('')
    try {
      await actions.send(command, view, '人类')
    } catch (error) {
      setMessage((error as Error).message)
    }
  }

  return <main className="iframe-document" data-path={view?.page.path}>
    {view && view.page.kind !== 'menu'
      ? <Human key={view.page.path} page={view.page} send={send}/>
      : <p className="empty">{view ? '请在功能菜单选择页面' : '正在加载业务页面…'}</p>}
    {message && <div className="toast" role="status">{message}</div>}
  </main>
}
