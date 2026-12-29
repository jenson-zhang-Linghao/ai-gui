import React, { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import './source-dialog.css'

const tabs = { html: 'HTML 页面', mdl: 'MDL 页面', backend: '共享后端' } as const
type Tab = keyof typeof tabs
type Props = {
  title: string
  page: string
  backend: string
  files: Record<string, string>
  initial: 'html' | 'mdl'
  close: () => void
}

export function SourceDialog({ title, page, backend, files, initial, close }: Props) {
  const [tab, select] = useState<Tab>(initial)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const path = tab === 'backend' ? backend : './pages/' + page + (tab === 'html' ? '.html.tsx' : '.mdl.mdx')
  return <dialog className="source-view" ref={dialog} onCancel={close}
    onClick={e => { if (e.target === dialog.current) close() }}>
    <article>
      <button className="icon close" onClick={close} aria-label="关闭"><X/></button>
      <h2>{title} <code>{path.split('/').pop()}</code></h2>
      <div className="source-tabs" role="group" aria-label="页面源码">
        {(Object.keys(tabs) as Tab[]).map(key =>
          <button key={key} aria-pressed={tab === key} onClick={() => select(key)}>{tabs[key]}</button>)}
      </div>
      <pre key={path} tabIndex={0}><code>{files[path]}</code></pre>
    </article>
  </dialog>
}
