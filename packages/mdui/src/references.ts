import { controlAction, isSubmit, type Page } from './components/index.js'
import { bindings } from './core/identity.js'
import type { DestinationRef } from './protocol.js'

// Reconstruct from the current business data. Positions are never part of a destination.
function destinations(page: Page) {
  const links = new Map<number, DestinationRef>()
  const keys = new Set<string>()
  for (const { c, row } of bindings(page)) {
    if (controlAction(c) !== 'click') continue
    const params: Record<string, string> = {}
    const navigation = page.navigation?.find(item => item === c)
    const action = navigation ? 'navigate' : c.operation ?? c.id ?? (page.path.slice(1) + '.' + c.label)
    if (navigation) params.path = navigation.path ?? navigation.label
    else {
      if (row?.id !== undefined) params.id = String(row.id)
      else if (row?.names[0]) params.row = row.names[0]
      if ('target' in page && page.target !== undefined)
        params[row?.id === undefined ? 'id' : 'parentId'] = String(page.target)
    }
    const kind = isSubmit(page, c) ? 'submit' : 'click'
    const key = JSON.stringify([action, params])
    if (keys.has(key)) throw Error('操作目标重复，请指定不同的业务 id 或 rowId：' + action)
    keys.add(key)
    links.set(c.ref, { action, params, kind })
  }
  return links
}

export function referenceMarkdown(page: Page, compact: string, view: string) {
  const links = destinations(page)
  const definitions: string[] = []
  const body = compact.replace(/\[([^\]\n]+)\]\((click|submit):(\d+)\)/g, (_, label, kind, id) => {
    const target = links.get(Number(id))
    if (!target || target.kind !== kind) throw Error('Markdown 链接与操作不一致')
    const query = new URLSearchParams(target.params).toString()
    const uri = encodeURIComponent(target.action).replaceAll('(', '%28').replaceAll(')', '%29')
    definitions.push('[' + id + ']: action:' + uri + (query ? '?' + query : '') + ' "' + kind + '"')
    return '[' + label + '][' + id + ']'
  }).split('\n')
  body[1] += ' · view=' + view
  if (definitions.length) body.push('', ...definitions)
  return body.join('\n')
}

// Only dispatch a complete match on this page. Never treat the action as a URL or executable code.
export function resolveDestination(page: Page, action: unknown, params: unknown) {
  if (typeof action !== 'string' || !params || typeof params !== 'object' || Array.isArray(params)) return
  const supplied = Object.entries(params)
  for (const [ref, link] of destinations(page)) {
    if (link.action === action && supplied.length === Object.keys(link.params).length &&
      supplied.every(([key, value]) => Object.hasOwn(link.params, key) && link.params[key] === value))
      return { ref, kind: link.kind }
  }
}
