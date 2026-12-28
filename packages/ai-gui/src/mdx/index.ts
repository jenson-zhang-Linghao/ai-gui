export { createMarkdownComponents, escapeData } from './components.js'
export type { Template, MarkdownRenderer } from '../renderers/markdown.js'

export async function compileTemplate(source: string, path = 'page.ai.mdx') {
  const { compile } = await import('@mdx-js/mdx')
  return String(await compile({ path, value: source }, { jsxImportSource: '@linghao-ai/ai-gui/mdx' }))
}
