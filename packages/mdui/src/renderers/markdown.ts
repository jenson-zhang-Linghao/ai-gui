import { parseForms } from '../protocol.js'
import { controlHint } from '../components/availability.js'
import type { AIFieldRenderers } from '../mdx/fields.js'
import type { Components } from '../components/tree.js'
import { isSubmit, visibleControls, type MenuView, type Page } from '../components/index.js'
import type { RouteMap } from '../core/routes.js'
import { createMarkdownComponents, escapeData } from '../mdx/components.js'
import DefaultPage from '../mdx/default.generated.js'

export type Template = (props: {
  page: Page; title: string; version: number
  components: ReturnType<typeof createMarkdownComponents>['components']
}) => string
export type MarkdownRenderer = (page: Page, version: number, base?: string) => string

export function createMarkdown(entries: RouteMap, menuPage: () => MenuView, definitions: Components, aiFields: AIFieldRenderers) {
  function markdown(page: Page, version: number, base?: string): string {
    const template = entries[page.path]?.template ?? DefaultPage
    const title = page.kind === 'list' ? page.pageTitle : page.title
    const { components, finish } = createMarkdownComponents(page, version, base, definitions, aiFields)
    const output = finish(template({ page, title: escapeData(title), version, components }))
    if (!output.startsWith('# ') || !output.split('\n', 2)[1]?.startsWith(page.path + ' · v' + version))
      throw Error(page.path + ' 的 MDX 模板应以标题和 <Location /> 开头')
    const tokens = parseForms(output).flat()
    const expected = visibleControls(page)
    const actual = new Set(tokens.map(t => (t.form ?? '') + ':' +
      (t.kind === 'field' ? 'field:' + t.name : t.kind + ':' + t.ref)))
    if (tokens.length !== expected.length || expected.some(c =>
      !actual.has((c.form ?? '') + ':' + (c.name ? 'field:' + c.name : (isSubmit(page, c) ? 'submit:' : 'click:') + c.ref)))) {
      throw Error(page.path + ' 的 MDX 模板与可见控件不一致')
    }
    return output
  }

  // A read-only directory must never advertise root refs while another page owns them.
  function menuMarkdown(page: Page, version: number) {
    if (page.kind === 'menu') return markdown(page, version)
    const menu = menuPage()
    const lines = ['# ' + menu.title, '当前 ' + page.path + ' · v' + version, '']
    for (const item of menu.navigation) {
      const link = page.navigation?.find(c => c.label === item.label)
        ?? (page.kind === 'list' ? page.toolbar.find(c => c.label === item.label) : undefined)
      const hint = controlHint(link ?? item) ?? controlHint(item)
      const entry = hint ? item.path + '（' + escapeData(hint) + '）' : page.navigation ? 'open("' + item.path + '")' : item.path
      lines.push('- ' + item.label + ' ' + entry + ' · ' + item.description)
    }
    const home = page.navigation?.find(c => c.label === menu.title)
    const blocked = home && controlHint(home)
    lines.push('', blocked ? menu.title + '（' + escapeData(blocked) + '）' : page.navigation ? 'open("/") 返回' + menu.title : '请先处理当前表单或弹窗，再打开' + menu.title + '。')
    return lines.join('\n')
  }
  return { markdown, menuMarkdown }
}
