import { parseLine } from '../protocol.js'
import { assertAvailable } from '../components/availability.js'
import { bindings, sameAction, inScope } from './identity.js'
import { controlAction, isSubmit, type Control } from '../components/index.js'
import type { Snapshot } from '../model.js'

export type Action = number | string | [number | string, number | string]
export type Session = {
  requireFormSubmission?: boolean
  snapshot: Snapshot
  execute: (command: string, version: number, source: string, signal?: AbortSignal) => Promise<{ status: number; message: string; download?: File }>
}
export type Receipt = { command: string; message: string; row?: string; legend?: string }
export const maxActions = 20

function target(value: unknown): value is number | string {
  return typeof value === 'number' ? Number.isSafeInteger(value) && value > 0 :
    typeof value === 'string' && !!value.trim() && value.length <= 80 && !/[\r\n]/.test(value)
}

export function validateActions(actions: unknown): asserts actions is Action[] {
  if (!Array.isArray(actions) || !actions.length || actions.length > maxActions)
    throw Error('一批需要 1 至 ' + maxActions + ' 个操作')
  for (const a of actions) {
    if (target(a)) continue
    if (!Array.isArray(a) || a.length !== 2 || !target(a[0]) ||
      !(typeof a[1] === 'number' && Number.isSafeInteger(a[1]) ||
        typeof a[1] === 'string' && a[1].length <= 40 && !/[\r\n]/.test(a[1])))
      throw Error('批量操作格式错误')
  }
}

type Bindings = ReturnType<typeof bindings>

function resolve(active: Bindings, selector: number | string, initial: Bindings, allowNumbers: boolean): Control {
  function selected(match: typeof active[number], scope?: string) {
    if (match.c.requiresRowId && (!scope || !/^#\d+$/.test(scope)))
      throw Error('有多个匹配，请用「#行ID/按钮名」指定对象：' + selector)
    assertAvailable(match.c)
    return match.c
  }
  const tagged = typeof selector === 'string' && /^\[(\d+)\](.*)$/.exec(selector)
  if (tagged) selector = Number(tagged[1])
  if (typeof selector === 'string' && /^\d+$/.test(selector)) selector = Number(selector)
  if (typeof selector === 'number') {
    const match = active.find(b => b.c.ref === selector)
    if (!allowNumbers || !match || (tagged && tagged[2] && tagged[2] !== match.c.label) ||
      (initial !== active && !sameAction(initial, active, selector)))
      throw Error('编号已失效或不存在，请使用当前页面的控件')
    return selected(match)
  }
  const split = selector.lastIndexOf('/')
  const label = selector.slice(split + 1)
  const scope = selector.slice(0, split)
  const quantities = split < 0 ? active.filter(b => b.c.type === 'quantity' && inScope(b.row, selector)) : []
  if (quantities.length === 1) return selected(quantities[0], selector)
  if (quantities.length > 1) throw Error('有多个匹配，请按 ID 区分：' + selector)
  if (/^#\d+$/.test(selector)) throw Error('当前页找不到：' + selector)
  const matches = active.filter(b => (b.c.label === label || b.c.field?.name === label || b.c.operation === label || b.c.aliases?.includes(label)) &&
    (split < 0 || inScope(b.row, scope)))
  if (matches.length !== 1) throw Error((matches.length ? '有多个匹配，请按 ID 区分：' : '当前页找不到：') + selector)
  return selected(matches[0], split < 0 ? undefined : scope)
}

export async function executeBatch(session: Session, version: number, actions: Action[], source: string,
  signal?: AbortSignal, onStep?: (receipt: Receipt) => void) {
  validateActions(actions)
  const { snapshot } = session
  const initial = bindings(snapshot.page)
  const receipts: Receipt[] = []
  const stop = (status: number, message: string) => ({ status, message, receipts })
  let allowNumbers = true
  for (const action of actions) {
    if (signal?.aborted || snapshot.version !== version) return stop(409, '页面已变化或任务已停止')
    const { page, markdown } = snapshot
    const fill = Array.isArray(action)
    const selector = fill ? action[0] : action
    let command: string
    let row: string | undefined
    let boundary = page.kind === 'confirm'
    if (action === 'back') {
      command = 'back()'
    } else {
      let c: Control
      try { c = resolve(receipts.length ? bindings(page) : initial, selector, initial, allowNumbers) }
      catch (error) { return stop(400, (error as Error).message) }
      if (fill !== (controlAction(c) === 'fill')) return stop(400, fill
        ? c.label + '需要点击，请直接使用编号'
        : c.label + '需要填值，格式为 [' + c.ref + ',"值"]')
      if (session.requireFormSubmission && c.form && (fill || isSubmit(page, c)))
        return stop(400, '请使用当前表单的 submit 操作一次提交字段')
      if (!fill && c.batchBoundary) boundary = true
      if (boundary && receipts.length && !allowNumbers) return stop(200, '已进入新表单，请核对后单独提交')
      command = fill ? 'fill(' + c.ref + ', ' + JSON.stringify(String(action[1])) + ')' : 'click(' + c.ref + ')'
      if (!fill) row = markdown.split('\n').find(line => parseLine(line).some(t => t.kind !== 'field' && t.ref === c.ref))?.replace(/\[([^\]]+)\]\((?:click|submit):\d+\)/g, '$1')
    }
    const result = await session.execute(command, version, source, signal)
    if (result.download) return stop(400, '请单独执行下载操作')
    if (result.status !== 200) return stop(result.status, result.message)
    const legend = row && page.kind === 'list' && page.rows.some(r => r.actions.some(a => command === 'click(' + a.ref + ')'))
      ? page.columns.map(col => col.heading ?? col.label).join(' ') : undefined
    const receipt = { command, message: result.message, row, legend }
    receipts.push(receipt)
    onStep?.(receipt)
    version++
    if (signal?.aborted || version !== snapshot.version) return stop(409, '页面已变化或任务已停止')
    if (boundary || snapshot.page.kind === 'confirm') {
      if (receipts.length < actions.length) return stop(200, '批次在确认步骤停止，剩余操作未执行')
      break
    }
    if (page.path !== snapshot.page.path || page.kind !== snapshot.page.kind || page.title !== snapshot.page.title)
      allowNumbers = false
  }
  return stop(200, receipts.at(-1)!.message)
}

export type Frame = Pick<Snapshot, 'markdown' | 'version'>
export function screenKey(md: string) {
  const [title, path] = md.split('\n', 2)
  return title + '\n' + path.replace(/ · v\d+/, '').replace(/ · view=[\w-]+$/, '')
}

// One-based replacement lines + final length. The receiving client needs only
// the indicated base version. A screen switch or an expensive patch gets a full frame.
export function markdownUpdate(base: Frame | undefined, next: Frame, forceFull = false) {
  const full = { mode: 'full' as const, markdown: next.markdown }
  if (forceFull || !base || screenKey(base.markdown) !== screenKey(next.markdown)) return full
  const before = base.markdown.split('\n')
  const after = next.markdown.split('\n')
  const lines = after.flatMap((line, i) => line === before[i] ? [] : ['@' + (i + 1) + ' ' + line])
  const markdown = ['# Δ v' + base.version + '→v' + next.version + ' · ' + after.length + '行', ...lines].join('\n')
  return markdown.length < next.markdown.length ? { mode: 'delta' as const, markdown } : full
}
