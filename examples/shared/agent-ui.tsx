import React, { useRef, useState } from 'react'
import { ChevronDown, Paperclip, Sparkles, Square, X } from 'lucide-react'
import type { AgentStatus } from '@linghao-ai/mdui'

export function AgentPrompt({ task, setTask, examples, placeholder, busy, connected, requestTask, stop, allowFile }: {
  task: string
  setTask: (value: string) => void
  examples: string[]
  placeholder: string
  busy: boolean
  connected: boolean
  allowFile?: boolean
  requestTask: (text: string, file?: File) => void
  stop: () => void
}) {
  const [open, setOpen] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const [attachment, setAttachment] = useState<File>()
  function submit() {
    setOpen(false)
    requestTask(task, allowFile ? attachment : undefined)
    setAttachment(undefined)
  }
  return <form className="task" onSubmit={e => { e.preventDefault(); if (!busy) submit() }}>
    {allowFile && <>
      <input hidden type="file" ref={picker} onChange={e => {
        setAttachment(e.currentTarget.files?.[0])
        e.currentTarget.value = ''
      }}/>
      <button type="button" className={attachment ? "task-file" : "icon"} disabled={busy} aria-label={attachment ? '移除附件 ' + attachment.name : '添加任务附件'}
        title={attachment ? '移除 ' + attachment.name : '添加任务附件'}
        onClick={() => attachment ? setAttachment(undefined) : picker.current?.click()}>
        {attachment ? <><span>{attachment.name}</span><X size={14}/></> : <Paperclip/>}
      </button>
    </>}
    <div className="task-input" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false) }}
      onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}>
      <input aria-label="AI 任务" placeholder={placeholder}
        value={task} onChange={e => setTask(e.target.value)} onFocus={e => e.target.select()} readOnly={busy} maxLength={400}/>
      <button type="button" aria-label="选择 AI 任务示例" className="icon" disabled={busy}
        onClick={() => setOpen(!open)} aria-expanded={open}><ChevronDown/></button>
      {open && <div className="task-menu">
        {examples.map(t =>
          <button type="button" key={t} onClick={() => { setTask(t); setOpen(false) }}>{t}</button>)}
      </div>}
    </div>
    {busy ? <button type="button" className="primary" onClick={stop}><Square size={13} fill="currentColor"/>停止任务</button>
      : <button className="primary" disabled={!connected || !task.trim()}><Sparkles size={16}/>执行任务</button>}
  </form>
}

export function AgentUsage({ agent }: { agent?: AgentStatus }) {
  return <>
    <h2>Pi Agent 调用明细</h2>
    <p>最近任务共 {agent?.calls} 次调用，消耗 {agent?.tokens.toLocaleString()} tokens。展开可查看每轮的 Markdown、模型回复与工具调用和实际执行结果。用量包含任务、提示词、简短历史及回复。</p>
    {!!agent?.requests?.length && <details className="round">
      <summary>业务接口请求 · {agent.requests.length} 次</summary>
      <p>请求体大小按 UTF-8 字节统计。view 由客户端传递，日志中已省略原文。模型只看到页面正文和数字编号。</p>
      <pre>{agent.requests.map(r => [
        r.method + ' ' + r.path + ' → HTTP ' + r.status + (r.version ? ' · v' + r.version : ''),
        r.bytes && '请求体 ' + r.bytes + ' B' + (r.viewBytes ? ' · 其中 view ' + r.viewBytes + ' B' : ''),
        r.body && JSON.stringify(JSON.parse(r.body), null, 2),
      ].filter(Boolean).join('\n')).join('\n\n')}</pre>
    </details>}
    {agent?.rounds.map((r, i) => <details key={i} className="round">
      <summary>第 {i + 1} 轮 · {{ full: '全页', delta: '增量', receipt: '回执' }[r.mode]} · {r.commands.length} 步 <b>{r.tokens} tokens</b></summary>
      <div>输入 {r.input ?? '—'} · 输出 {r.output ?? '—'}</div>
      <h4>页面 Markdown</h4>
      <pre>{r.markdown}</pre>
      <h4>模型回复与工具调用</h4>
      <pre>{r.reply}</pre>
      <h4>实际执行</h4>
      <code>{r.commands.join(' → ') || '无页面操作'}</code>
      {r.result && <div>{r.result}</div>}
      {r.cut && <p>{r.cut}</p>}
    </details>)}
  </>
}
