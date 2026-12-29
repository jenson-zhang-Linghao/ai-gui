import { treeBindings } from '../components/tree.js'
import { visibleControls, type Page } from '../components/index.js'

type Row = { id?: number; names: string[]; role: string }

// A ref is a position in one snapshot. The identity excludes positions and
// input values, but includes the logical target and the role of the control.
export function bindings(page: Page) {
  const rows = new Map<number, Row>()
  const roles = new Map<number, string | readonly unknown[]>()
  let context: unknown = null
  if (page.kind === 'tree') {
    for (const { control, path, row } of treeBindings(page)) {
      roles.set(control.ref, path)
      if (row) {
        const names = row.title ? [row.title, ...row.aliases ?? []] : row.aliases ?? []
        rows.set(control.ref, { id: row.rowId, names, role: 'row' })
      }
    }
  } else if (page.kind === 'list') {
    for (const row of page.rows) {
      const names: string[] = []
      if (typeof row.cells[0] === 'string') names.push(row.cells[0])
      for (const cell of row.cells) {
        if (typeof cell === 'string') continue
        if (cell.kind === 'profile') names.push(cell.name)
        if (cell.kind === 'stack' && cell.link) rows.set(cell.link.ref, { id: row.id, names, role: 'link' })
      }
      for (const c of row.actions) rows.set(c.ref, { id: row.id, names, role: 'action' })
    }
    if (page.prev) roles.set(page.prev.ref, 'prev')
    if (page.next) roles.set(page.next.ref, 'next')
  } else if (page.kind !== 'menu') {
    context = [page.parent, page.target]
    roles.set(page.submit.ref, 'submit')
    roles.set(page.cancel.ref, 'cancel')
    for (const row of page.rows ?? []) {
      const names = [row.title, ...(row.aliases ?? [])]
      for (const c of row.controls ?? []) rows.set(c.ref, { id: row.rowId, names, role: 'row' })
    }
  }
  for (const link of page.navigation ?? []) roles.set(link.ref, 'navigation')
  return visibleControls(page).map(c => {
    const row = rows.get(c.ref)
    const key = JSON.stringify([page.path, page.kind, page.title, context, roles.get(c.ref) ?? row?.role,
      row?.id ?? row?.names[0], c.type, c.field?.type, c.operation, c.form, c.submit, c.name, c.id, c.label, c.danger, c.batchBoundary, c.requiresRowId])
    return { c, key, row }
  })
}

type Bindings = ReturnType<typeof bindings>
export function sameAction(before: Bindings, after: Bindings, ref: number) {
  const key = before.find(b => b.c.ref === ref)?.key
  return key !== undefined && after.find(b => b.c.ref === ref)?.key === key &&
    before.filter(b => b.key === key).length === 1 && after.filter(b => b.key === key).length === 1
}

// An ID is never a display name or an alias, even when its row is off-screen.
export function inScope(row: Row | undefined, scope: string) {
  if (/^#?\d+$/.test(scope)) return row?.id !== undefined && String(row.id) === scope.replace(/^#/, '')
  return row?.names.includes(scope) ?? false
}
