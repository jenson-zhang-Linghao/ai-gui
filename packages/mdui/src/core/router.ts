import { assertAvailable, assertWritable, isAvailable } from '../components/availability.js'
import type { Components } from '../components/tree.js'
import { isDialog, visibleControls, type Change, type Destination, type Page } from '../components/index.js'
import type { Command } from './runtime.js'
import { defineRoutes, type RouteMap } from './routes.js'

export type PageInstance<S> = {
  page: Page
  apply: (cmd: Command) => Promise<Change<S>>
  transient?: boolean
}

export function mapPage<Local, State>(view: PageInstance<Local>, merge: (state: Local) => State): PageInstance<State> {
  return {
    ...view,
    async apply(cmd) {
      const result = await view.apply(cmd)
      return { ...result, state: merge(result.state) }
    },
  }
}

type AppOptions<R extends RouteMap, S, Bookmark> = {
  manifest: ReturnType<typeof defineRoutes<R>>
  initialState: () => S
  components?: Components
  pages: { [K in Exclude<keyof R, '/'>]: (data: S, components: Components) => PageInstance<S> }
  capture?: (data: S, path: keyof R & string) => Bookmark
  enter?: (data: S, to: Destination, restore?: Bookmark) => S
  decorate?: (page: Page, data: S) => void
}

export function defineApp<const R extends RouteMap, S, Bookmark = undefined>(options: AppOptions<R, S, Bookmark>) {
  const { pages, initialState, capture, enter, decorate } = options
  const manifest = options.components
    ? defineRoutes(options.manifest.entries, { aiFields: options.manifest.aiFields, components: [...options.manifest.components, ...options.components] })
    : options.manifest
  const { entries, paths, knownPath, menuPage } = manifest
  type Path = keyof R & string
  type Location = { path: Path; bookmark?: Bookmark }
  type State = { data: S; path: Path; history: Location[] }
  for (const path of paths) {
    if (path !== '/' && !Object.hasOwn(pages, path)) throw Error('未注册页面 ' + path)
  }
  function initial(): State {
    return { data: initialState(), path: '/', history: [] }
  }
  // History holds navigation state only. Application data survives back().
  function go(state: State, to: Destination, restore?: Location): State {
    const { path } = to
    if (!knownPath(path)) throw Error('未知页面')
    const route = entries[path]
    assertAvailable({ label: route.title, disabled: route.disabled, busy: route.busy })
    let history = state.history
    if (path === '/') history = []
    else if (restore || (to.replace && history.at(-1)?.path === path)) history = history.slice(0, -1)
    else if (!to.replace && path !== state.path) {
      history = [...history.slice(-19), { path: state.path, bookmark: capture?.(state.data, state.path) }]
    }
    return { path, history, data: enter ? enter(state.data, to, restore?.bookmark) : state.data }
  }
  function describe(state: State) {
    const { data, path, history } = state
    const last = history.at(-1)
    const view = path === '/' ? undefined : pages[path as Exclude<keyof R, '/'>](data, manifest.components)
    const page: Page = view ? { ...view.page, path, pageTitle: entries[path].title } : menuPage()
    const links = new Map<number, Path>()
    if (page.kind === 'menu') {
      for (const item of page.navigation) {
        if (!knownPath(item.path)) throw Error('未知页面')
        links.set(item.ref, item.path)
      }
    } else if (page.kind === 'list' || page.kind === 'tree' || view?.transient) {
      const toolbar = page.kind === 'list' ? page.toolbar : []
      // A toolbar button with the route title replaces its navigation link.
      for (const item of toolbar) {
        const target = paths.find(p => p !== path && entries[p].title === item.label)
        if (target && !isAvailable(entries[target])) {
          item.disabled = entries[target].disabled
          item.busy = entries[target].busy
        }
      }
      const offset = visibleControls(page).length
      page.navigation = paths.filter(p => p !== path && !toolbar.some(c => c.label === entries[p].title))
        .map((p, i) => {
          const ref = offset + i + 1
          links.set(ref, p)
          return { type: 'button', ref, path: p, label: entries[p].title, aliases: entries[p].aliases, disabled: entries[p].disabled, busy: entries[p].busy }
        })
      if (last && (page.kind === 'list' || page.kind === 'tree')) page.previousTitle = entries[last.path].title
    }
    decorate?.(page, data)
    const controls = visibleControls(page)
    const count = controls.filter(isAvailable).length
    function back(current: State, location: Location) {
      return { state: go(current, location, location), message: '已返回' + entries[location.path].title }
    }
    async function apply(cmd: Command) {
      if (cmd.action === 'read') return { state, message: '已读取页面 · ' + count + ' 个可用操作' }
      if ('ref' in cmd) {
        const control = controls.find(item => item.ref === cmd.ref)
        if (control) assertWritable(control, cmd.action === 'fill' ? cmd.value : undefined)
      }
      if (cmd.action === 'back' && isDialog(page)) assertAvailable(page.cancel)
      const target = cmd.action === 'open' ? cmd.path : cmd.action === 'click' ? links.get(cmd.ref) : undefined
      if (target !== undefined) {
        if (!page.navigation) throw Error('请先退出当前表单或弹窗')
        if (!knownPath(target)) throw Error('未知页面')
        // open(path) must respect the same state as the corresponding link.
        const link = page.navigation.find(item => links.get(item.ref) === target)
          ?? (page.kind === 'list' ? page.toolbar.find(item => item.label === entries[target].title) : undefined)
        if (link) assertAvailable(link)
        const base = view?.transient && last ? go(state, last, last) : state
        return { state: go(base, { path: target }), message: '已打开' + entries[target].title + '页面' }
      }
      if (!view) throw Error(cmd.action === 'back' ? '已在顶层功能菜单' : '请选择菜单中的功能编号')
      if (cmd.action === 'back' && (page.kind === 'list' || page.kind === 'tree') && last) return back(state, last)
      const result = await view.apply(cmd)
      if (result.download) {
        if (result.navigate || result.back) throw Error('下载不能同时跳转页面')
        return { state, message: result.message, download: result.download }
      }
      const next = { ...state, data: result.state }
      if (result.back && last) return back(next, last)
      return { state: result.navigate ? go(next, result.navigate) : next, message: result.message }
    }
    return { page, apply, count }
  }
  return { manifest, initial, describe }
}

export type Application<S> = {
  manifest: Pick<ReturnType<typeof defineRoutes>, 'knownPath' | 'markdown' | 'menuMarkdown' | 'routes'>
    & { components?: Components }
  initial: () => S
  describe: (state: S) => PageInstance<S>
}
