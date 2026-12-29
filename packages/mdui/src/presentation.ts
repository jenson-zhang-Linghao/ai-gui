import { controlHint } from './components/availability.js'
import type { AgentStatus, Page, Snapshot } from './model.js'

export type PageView = { html: string; version: number; path: string }

// Only the human navigation bar needs route links. AI operations are entirely in Markdown.
export function labSnapshot(snapshot: Snapshot, routes: Record<string, string>) {
  const { page, ...rest } = snapshot
  const navigation = page.navigation && Object.entries(routes).map(([path, title]) => {
    const link = page.navigation?.find(c => c.label === title)
      ?? (page.kind === 'list' ? page.toolbar.find(c => c.label === title) : undefined)
    return { path, title, link: link && { ref: link.ref, hint: controlHint(link) } }
  })
  return {
    ...rest, routes, path: page.path, pageTitle: page.pageTitle, kind: page.kind, title: page.title,
    previousTitle: 'previousTitle' in page ? page.previousTitle : undefined,
    navigation,
  }
}

export type LabSnapshot = ReturnType<typeof labSnapshot> & { agent?: AgentStatus }

function escapeText(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function documentHtml(page: Page, html: string, message: string, basePath: string) {
  const title = escapeText(page.pageTitle)
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + '</title>' +
    '<link rel="stylesheet" href="' + basePath + '/view.css"></head><body><main class="gui-document">' +
    '<header class="toolbar"><h1>' + title + '</h1>' +
    (message ? '<span role="status">' + escapeText(message) + '</span>' : '') +
    '</header>' + html + '</main></body></html>'
}
