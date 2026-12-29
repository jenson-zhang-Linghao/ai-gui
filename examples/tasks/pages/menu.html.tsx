import React from 'react'
import { ChevronRight, CalendarDays, CheckCircle, ListTodo, LayoutGrid } from 'lucide-react'
import type { MenuTemplateProps } from '@linghao-ai/mdui/ssr'

const pageIcons = { '/tasks': ListTodo, '/done': CheckCircle, '/plan': CalendarDays }

export default function MenuHtml({ page, button, hint }: MenuTemplateProps) {
  return <div className="feature-menu" aria-label={page.title}>
    {page.navigation.map(link => {
      const Icon = pageIcons[link.path as keyof typeof pageIcons] ?? LayoutGrid
      return <button key={link.path} {...button(link)}>
        <span className="feature-icon"><Icon size={21}/></span>
        <span className="feature-text">
          <strong>{link.label}</strong><small>{link.description}</small>{hint(link)}
        </span>
        <ChevronRight size={17}/>
      </button>
    })}
  </div>
}
