import React, { useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Monitor, X } from 'lucide-react'
import type { PageRequest } from '@linghao-ai/mdui'
import { AgentView, Console } from '@linghao-ai/mdui/devtools'
import { ServerView } from '@linghao-ai/mdui/react'
import { AgentPrompt, AgentUsage } from '../shared/agent-ui'
import { useLab, agentPost, basePath } from '../shared/lab'
import './style.css'

const examples = ['下载订单模板', '校验我提供的附件，导出标题为“今日订单”的报告', '下载订单模板，再用该模板校验订单号']

function Files() {
  const [message, notify] = useState('')
  const [task, setTask] = useState(examples[0])
  const [hover, setHover] = useState<number>()
  const usage = useRef<HTMLDialogElement>(null)
  const { snapshot, dispatch, agentConnected, connected, clear, idle } = useLab(notify)
  if (!snapshot) return <p className="loading">正在加载…</p>
  const { agent, version } = snapshot
  const ready = connected && agentConnected && !!agent?.ready
  async function send(command: PageRequest, source = '控制台', current?: number) {
    try {
      const reply = await dispatch(command, source, current)
      notify(reply.message)
    } catch (e) { notify((e as Error).message) }
  }
  async function requestTask(text: string, file?: File) {
    if (!ready) return notify('请配置模型后再运行自然语言任务')
    try {
      await idle()
      await agentPost('task', { task: text, version }, file)
    } catch (e) { notify((e as Error).message) }
  }
  return <>
    <nav><div className="wrap">
      <img src="/mark.svg" alt="" width="34"/><strong>MDUI</strong><span className="brand-label">文件实验台</span>
      <span className={'sync' + (connected ? '' : ' offline')}>{connected ? '实时同步' : '重新连接中'}</span>
      <a className="guide" href={basePath + '/view'} target="_blank" rel="noreferrer">原生 HTML</a>
    </div></nav>
    <main className="wrap">
      <div className="toolbar"><h1>{snapshot.pageTitle}</h1><code>{snapshot.path}</code>
        <div className="demo"><AgentPrompt key={version} allowFile task={task} setTask={setTask} examples={examples}
          placeholder="输入任务或添加附件" busy={!!agent?.running} connected={ready} requestTask={requestTask}
          stop={() => agentPost('stop').catch(e => notify(e.message))}/></div>
      </div>
      <div className="workspace">
        <section className="panel human">
          <header><Monitor className="blue"/><h2>人类视图</h2></header>
          <ServerView basePath={basePath} send={send} hover={hover} onHover={setHover}/>
        </section>
        <section className="panel ai">
          <AgentView snapshot={snapshot} send={send} hover={hover} onHover={setHover} expand={null} notify={notify}>
            <span>服务端渲染</span>
          </AgentView>
        </section>
        <section className="panel terminal">
          <Console snapshot={snapshot} send={send} requestTask={requestTask} expand={null}
            usage={() => usage.current?.showModal()} help={() => notify('在订单文件页输入 click(1) 下载模板，或在 AI 视图选择文件并提交。')}
            clear={() => clear('clear').catch(e => notify(e.message))}/>
        </section>
      </div>
      <p className="file-status" role="status">{message || '在任一视图下载模板，再选择下载的 .txt 文件上传校验。手动操作无需模型。'}</p>
    </main>
    <dialog ref={usage}><article><button className="icon close" aria-label="关闭" onClick={() => usage.current?.close()}><X/></button>
      <AgentUsage agent={agent}/></article></dialog>
  </>
}

createRoot(document.getElementById('root')!).render(<Files/>)
