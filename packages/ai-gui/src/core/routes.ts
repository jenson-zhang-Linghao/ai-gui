import type { Availability } from '../components/availability.js'
import type { AIFieldRenderers } from '../mdx/fields.js'
import { registry, type Components } from '../components/tree.js'
import type { MenuView } from '../components/index.js'
import { createMarkdown, type Template } from '../renderers/markdown.js'

export type Route = Availability & {
  title: string
  description?: string
  template?: Template
  aliases?: string[]
}
export type RouteMap = Record<string, Route> & { '/': Route }

// Safe to share with the browser. State and handlers live in defineApp.
export function defineRoutes<const R extends RouteMap>(entries: R, options: { components?: Components; aiFields?: AIFieldRenderers } = {}) {
  const aiFields = Object.freeze({ ...options.aiFields })
  const components = registry(options.components)
  type Path = keyof R & string
  const paths = Object.keys(entries) as Path[]
  if (!Object.hasOwn(entries, '/')) throw Error('缺少首页 /')
  const titles = new Set<string>()
  const reserved = new Set(['/menu', '/page', '/events', '/view-events', '/frame-view'])
  for (const path of paths) {
    if (!/^\/(?:[\w-]+(?:\/[\w-]+)*)?$/.test(path)) throw Error('无效页面路径 ' + path)
    if (reserved.has(path) || path.startsWith('/ai/')) throw Error('页面路径与框架接口冲突 ' + path)
    const title = entries[path].title
    if (!title.trim() || titles.has(title)) throw Error('缺少或重复的页面标题 ' + title)
    titles.add(title)
  }
  const routes = Object.fromEntries(paths.map(path => [path, entries[path].title])) as Record<Path, string>
  const knownPath = (path: string): path is Path => Object.hasOwn(entries, path)
  function menuPage(): MenuView & { path: '/'; pageTitle: string } {
    const title = entries['/'].title
    return {
      path: '/', kind: 'menu', title, pageTitle: title,
      navigation: paths.filter(path => path !== '/').map((path, i) => ({
        type: 'button', ref: i + 1, path, label: entries[path].title,
        disabled: entries[path].disabled, busy: entries[path].busy,
        aliases: entries[path].aliases, description: entries[path].description ?? '',
      })),
    }
  }
  return { entries, paths, routes, knownPath, menuPage, components, aiFields, ...createMarkdown(entries, menuPage, components, aiFields) }
}
