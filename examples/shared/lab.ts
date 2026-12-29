import { useEffect, useEffectEvent, useState } from 'react'
import type { AgentStatus, Entry } from '@linghao-ai/mdui'
import { acceptView, currentView, post, useGuiSession } from '@linghao-ai/mdui/react'

export const basePath: string = import.meta.env.MDUI_BASE_PATH
const clientId = crypto.randomUUID()
let taskView: string | undefined
const agentURL = import.meta.env.VITE_AGENT_URL || 'http://127.0.0.1:' + (Number(location.port) + 7)
type Status = { agent?: AgentStatus; entries: Entry[] }

export async function agentPost(path: 'task' | 'stop' | 'clear', body = {}, file?: File) {
  if (path === 'task') {
    taskView = currentView(basePath)
    body = { ...body, view: taskView, clientId }
  } else taskView = undefined
  const form = file && new FormData()
  if (form && file) {
    form.set('request', JSON.stringify(body))
    form.set('attachment', file)
  }
  const response = await fetch(agentURL + '/ai/' + path, {
    method: 'POST', headers: form ? {} : { 'Content-Type': 'application/json' },
    body: form ?? JSON.stringify(body), signal: AbortSignal.timeout(5000), redirect: 'error',
  }).catch(() => { throw Error('无法连接 Agent 服务，请检查 ' + agentURL) })
  if (!response.ok) throw Error((await response.json()).error || 'Agent 请求失败')
}

// Only the browser joins the business snapshot with the independent task stream.
export function useLab(onError: (message: string) => void) {
  const gui = useGuiSession(onError, { basePath })
  const [status, setStatus] = useState<Status>()
  useEffect(() => {
    let stream: EventSource
    let retry: number | undefined
    function connect() {
      stream = new EventSource(agentURL + '/ai/events?client=' + clientId)
      stream.addEventListener('download', event => {
        if (!taskView || taskView !== currentView(basePath)) return
        const { bytes, name } = JSON.parse(event.data)
        const file = new Blob([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))])
        const link = document.createElement('a')
        link.download = name
        link.href = URL.createObjectURL(file)
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      })
      stream.addEventListener('page', event => {
        if (!taskView || taskView !== currentView(basePath)) return
        const next = JSON.parse(event.data).view
        acceptView(next, taskView, basePath)
        taskView = next
      })
      stream.onmessage = event => setStatus(JSON.parse(event.data))
      stream.onerror = () => {
        setStatus(undefined)
        // EventSource retries dropped connections but may close on first contact.
        if (stream.readyState === EventSource.CLOSED) retry = window.setTimeout(connect, 3000)
      }
    }
    connect()
    return () => { window.clearTimeout(retry); stream.close() }
  }, [])
  const agent = status?.agent
  const snapshot = gui.snapshot && {
    ...gui.snapshot, agent,
    entries: [...gui.snapshot.entries, ...(status?.entries ?? [])].sort((a, b) => a.time - b.time).slice(-100),
  }

  // The isolated human iframe also makes its own submissions.
  const last = gui.snapshot?.entries.at(-1)
  const manual = useEffectEvent(() => {
    if (agent?.running && last?.source === '人类' && last.time >= (agent.started ?? 0))
      void agentPost('stop', { manual: true }).catch(error => onError(error.message))
  })
  useEffect(() => { manual() }, [last?.id])

  const dispatch: typeof gui.dispatch = async (command, source, version) => {
    if (agent?.running && command !== 'read()') await agentPost('stop', { manual: true })
    return gui.dispatch(command, source, version)
  }
  async function clear(path: 'clear' | 'reset') {
    if (status) await agentPost('clear')
    await post(path, {}, { basePath })
  }
  return { ...gui, snapshot, dispatch, clear, agentConnected: !!status }
}
