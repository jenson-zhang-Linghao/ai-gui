import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowLeft, ChevronDown, Monitor, Play, Square, SquareTerminal, X } from 'lucide-react'
import { type PageRequest, type AgentStatus } from '@linghao-ai/mdui'
import { AgentView, Console, Expand } from '@linghao-ai/mdui/devtools'
import { ServerView, post } from '@linghao-ai/mdui/react'
import { parseReferences } from '@linghao-ai/mdui/protocol'
import { useLab, agentPost, basePath } from '../shared/lab'
import { AgentPrompt, AgentUsage } from '../shared/agent-ui'
import { SourceDialog } from '../shared/source-dialog'
import './style.css'

const files = import.meta.glob<string>(['./pages/*.html.tsx', './pages/*.mdl.mdx', './app.ts', './routes.ts'],
  { query: '?raw', eager: true, import: 'default' })

const examples = [
  '列出所有未完成的任务和计划日期',
  '添加待办「准备项目周报」',
  '把「核对下周日程」安排到 2028-02-29',
  '完成「整理会议记录」，然后打开已完成列表',
  '把「发布本周简报」恢复到待办事项',
]

function Details({ kind, agent, close }: { kind: 'usage' | 'help'; agent?: AgentStatus; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog ref={dialog} onCancel={close} onClick={e => { if (e.target === dialog.current) close() }}>
    <article>
      <button className="icon close" aria-label="关闭" onClick={close}><X/></button>
      {kind === 'usage' ? <AgentUsage agent={agent}/> : <>
        <h2>待办 Agent 使用指南</h2>
        <p>在顶部选择任务示例，或在控制台输入自然语言任务。执行时会将任务、页面 Markdown 和简短历史发送给 DeepSeek，可能产生费用。请使用模拟数据。</p>
        <p>在服务端配置 DEEPSEEK_API_KEY 后重启即可使用模型。脚本回放和以下指令均可离线使用。停止任务会保留已完成的操作。</p>
        <dl>
          <dt>read()</dt><dd>读取当前页面</dd>
          <dt>open("/tasks")</dt><dd>打开待办事项</dd>
          <dt>{'submit({"action":2,"fields":{"title":"准备周报"}})'}</dt><dd>在待办事项页添加任务</dd>
          <dt>open("/plan")</dt><dd>查看任务安排，按 plannedDate.任务ID 填写日期</dd>
          <dt>open("/done")</dt><dd>查看已完成的任务</dd>
        </dl>
      </>}
    </article>
  </dialog>
}

function Tasks() {
  const [error, setError] = useState('')
  const [hover, setHover] = useState<number>()
  const [task, setTask] = useState(examples[0])
  const [modal, setModal] = useState<'usage' | 'help' | 'html' | 'mdl'>()
  const [focus, setFocus] = useState(() => new URLSearchParams(location.search).get('view') === 'agent')
  const [script, setScript] = useState(false)
  const [playing, setPlaying] = useState(false)
  const playback = useRef(0)
  const { snapshot, connected, dispatch, idle, clear, agentConnected } = useLab(setError)
  if (!snapshot) return <p className="loading">正在连接任务中心…</p>
  const { agent, version, routes } = snapshot
  const page = snapshot
  const busy = !!agent?.running
  const offline = !busy && (script || !agent?.ready)

  function toggleConsole() {
    const url = new URL(location.href)
    if (focus) url.searchParams.delete('view')
    else url.searchParams.set('view', 'agent')
    history.replaceState(null, '', url)
    setFocus(!focus)
  }

  function stopPlayback() {
    playback.current++
    setPlaying(false)
  }

  async function runScript() {
    if (playing) return stopPlayback()
    const id = ++playback.current
    setError('')
    setPlaying(true)
    let current = version
    let doc = parseReferences(page.markdown)
    try {
      for (const command of ['open("/tasks")', 'open("/plan")', 'open("/done")', 'open("/tasks")', 'read()']) {
        if (playback.current !== id) return
        const result = await post('action', { version: current, view: doc.view, command, source: '示例' }, { basePath })
        current = result.version
        if (result.markdown) doc = parseReferences(result.markdown.split('\n\n').slice(1).join('\n\n'))
        await new Promise(resolve => setTimeout(resolve, 650))
      }
    } catch (e) {
      if (playback.current === id) setError((e as Error).message)
    } finally {
      if (playback.current === id) stopPlayback()
    }
  }

  async function send(command: PageRequest, source = '人类', base?: number) {
    if (playing) stopPlayback()
    setError('')
    try { await dispatch(command, source, base) }
    catch (e) { setError((e as Error).message) }
  }

  async function manage(action: 'clear' | 'stop' | 'task', text?: string, file?: File) {
    setError('')
    if (!connected && action !== 'stop') return setError('请等待本地服务重新连接')
    if (action === 'task') {
      if (!agentConnected) return setError('Agent 服务未连接')
      if (!agent?.ready) return setError('请配置 DEEPSEEK_API_KEY 并重启服务，或使用本地指令')
      if (busy || playing) return setError('请先停止当前任务')
      if (!text?.trim()) return
      setTask(text)
      setScript(false)
    }
    if (action === 'clear') stopPlayback()
    try {
      if (action !== 'stop') await idle()
      if (action === 'clear') await clear(action)
      else await agentPost(action, action === 'task' ? { task: text, version } : {}, file)
    } catch (e) { setError((e as Error).message) }
  }

  return <>
    <nav><div className="wrap">
      <img src="/mark.svg" alt="" width="34"/><strong>MDUI</strong>
      <div className="page-nav">
        {Object.keys(routes).map(path => {
          const link = page.navigation?.find(item => item.path === path)?.link
          const hint = link?.hint
          return <button key={path} aria-current={page.path === path ? 'page' : undefined}
            disabled={!connected || !page.navigation || !!hint} title={hint}
            onClick={() => send('open("' + path + '")')}>{routes[path]}</button>
        })}
      </div>
      <span className={'sync' + (connected ? '' : ' offline')}>{connected ? '实时同步' : '重新连接中'}</span>
      <button className="agent-toggle" aria-pressed={focus} onClick={toggleConsole}>
        <SquareTerminal size={16}/>{focus ? '返回工作台' : 'Agent 控制台'}
      </button>
    </div></nav>
    <main className="wrap">
      <div className="toolbar">
        {(page.kind === 'list' || page.kind === 'tree') && page.previousTitle && <button className="icon go-back" aria-label="返回"
          onClick={() => send('back()')}><ArrowLeft/></button>}
        <h1>{page.pageTitle}</h1><code>{page.path}</code>
        <div className="demo">
          <div className="select mode">
            <select aria-label="任务模式" disabled={busy || playing} value={offline ? 'script' : 'model'}
              onChange={e => setScript(e.target.value === 'script')}>
              <option value="model" disabled={!agent?.ready}>{!agentConnected ? 'Agent 未连接' : agent?.ready ? 'DeepSeek' : 'DeepSeek（未配置）'}</option>
              <option value="script">脚本回放</option>
            </select><ChevronDown size={15}/>
          </div>
          {offline ? <button className="primary" onClick={runScript} disabled={!playing && !connected}>
            {playing ? <Square size={13}/> : <Play size={14}/>}{playing ? '停止示例' : '演示跨页查看任务'}
          </button> : <AgentPrompt key={version} allowFile={snapshot.markdown.includes(':file]')} task={task} setTask={setTask} examples={examples}
            placeholder="输入任务，例如添加待办「准备周报」" busy={busy} connected={connected}
            requestTask={(text, file) => manage('task', text, file)} stop={() => manage('stop')}/>}
        </div>
      </div>
      {error && <div className="task-error" role="alert">{error}<button className="icon" aria-label="关闭提示" onClick={() => setError('')}><X/></button></div>}
      <div className={'workspace tasks' + (focus ? ' expanded' : '')}>
        <section className="panel human" hidden={focus}>
          <header><Monitor className="blue"/><h2>任务清单</h2>
            <button className="source-link" onClick={() => setModal('html')}>HTML 源码</button></header>
          <ServerView basePath={basePath} send={send} hover={hover} onHover={setHover}/>
        </section>
        <section className="panel ai" hidden={focus}>
          <AgentView snapshot={snapshot} send={send} hover={hover} onHover={setHover} expand={null} notify={setError}>
            <span>服务端渲染</span>
            <button className="source-link" onClick={() => setModal('mdl')}>MDL 源码</button>
          </AgentView>
        </section>
        <section className="panel terminal">
          <Console snapshot={snapshot} send={cmd => send(cmd, '控制台')} requestTask={text => manage('task', text)}
            usage={() => setModal('usage')} help={() => setModal('help')} clear={() => manage('clear')}
            expand={<Expand name="控制台" expanded={focus} toggle={toggleConsole}/>}/>
        </section>
      </div>
      <p className="agent-notice">{agent?.ready
        ? '自然语言任务会将任务内容、页面和简短历史发送给 DeepSeek，可能产生费用。'
        : agentConnected ? '配置 DEEPSEEK_API_KEY 并重启 Agent 服务即可使用自然语言任务。' : 'Agent 服务未连接。'} 本地指令和脚本回放无需模型。</p>
    </main>
    {modal === 'html' || modal === 'mdl'
      ? <SourceDialog title={page.pageTitle} page={page.path.slice(1) || 'menu'} files={files}
          backend={page.path === '/' ? './routes.ts' : './app.ts'} initial={modal} close={() => setModal(undefined)}/>
      : modal && <Details kind={modal} agent={agent} close={() => setModal(undefined)}/>}
  </>
}

document.title = 'MDUI · 任务中心'
createRoot(document.getElementById('root')!).render(<Tasks/>)
