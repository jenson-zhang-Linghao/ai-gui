import { bindings, sameAction } from './core/identity.js'
import { parseCommand } from './core/runtime.js'
import type { Snapshot } from './model.js'

export type PageView = Pick<Snapshot, 'page' | 'version'>

export async function post(path: string, data = {}) {
  const response = await fetch('/ai/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  const result = await response.json()
  if (!response.ok) throw Error(result.error || result.message)
  return result as PageView & { message: string }
}

export function createPageActions() {
  let pending = Promise.resolve()
  let lastEdit: { base: number; view: PageView } | undefined
  function send(command: string, { page, version }: PageView, source: string) {
    const edit = source === '人类' && command.startsWith('fill(')
    const result = pending.then(async () => {
      const prior = lastEdit
      lastEdit = undefined
      let requestVersion = version
      let base = version
      if (prior && source === '人类' && version >= prior.base && version < prior.view.version) {
        const cmd = parseCommand(command)
        const search = page.kind === 'form' && page.rows?.[0]?.style === 'search' ? page.rows[0] : undefined
        const canFollow = search ? edit && 'ref' in cmd && search.controls?.some(c => c.ref === cmd.ref)
          : edit || page.kind === 'form' || page.kind === 'tree'
        if (!canFollow || !('ref' in cmd) || !sameAction(bindings(page), bindings(prior.view.page), cmd.ref))
          throw Error('控件已变化，请核对当前页面后重新操作')
        requestVersion = prior.view.version
        base = prior.base
      }
      const reply = await post('ui-action', { command, version: requestVersion, source })
      if (edit) lastEdit = { base, view: reply }
      return reply
    })
    pending = result.then(() => {}, () => {})
    return result
  }
  return { send, idle: () => pending }
}
