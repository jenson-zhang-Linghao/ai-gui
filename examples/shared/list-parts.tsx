import React from 'react'
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react'
import type { Control } from '@linghao-ai/mdui'
import type { ListTemplateProps } from '@linghao-ai/mdui/ssr'

export function SearchBox({ query, field, clear }: Pick<ListTemplateProps, 'field' | 'clear'> & { query: Control }) {
  return <div className="search">
    <Search size={16}/>{field(query)}
    {query.value && <button className="plain" {...clear(query)} aria-label="清空搜索"><X size={14}/></button>}
  </div>
}

export function Person({ id, name }: { id: number; name: string }) {
  return <div className="profile">
    <span className={'avatar a' + id % 6} aria-hidden>{Array.from(name)[0]}</span>
    <div><strong>{name}</strong><small>ID: {id}</small></div>
  </div>
}

export function Pager({ page, button }: Pick<ListTemplateProps, 'page' | 'button'>) {
  return <div className="pagination">
    <span>共 {page.total} 条</span>
    <button aria-label="上一页" {...(page.prev ? button(page.prev) : { disabled: true })}><ChevronLeft size={15}/></button>
    <b>{page.current}</b> / {page.pages}
    <button aria-label="下一页" {...(page.next ? button(page.next) : { disabled: true })}><ChevronRight size={15}/></button>
  </div>
}
