// @mdx-js/mdx supplies JSX to this runtime. It returns plain Markdown strings.
type Props = Record<string, unknown> & { children?: unknown }
type Element = string | ((props: Props) => string)
function text(value: unknown): string {
  if (Array.isArray(value)) return value.map(text).join('')
  if (value == null || typeof value === 'boolean') return ''
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  throw Error('MDX 只能插入文本和组件')
}

export function Fragment({ children }: Props) {
  return text(children)
}

export function jsx(type: Element, props: Props) {
  if (typeof type === 'function') return type(props)
  const value = text(props.children)
  if (/^h[1-6]$/.test(type)) return '#'.repeat(Number(type[1])) + ' ' + value
  switch (type) {
    case 'p': case 'ul': case 'pre': return value
    case 'br': return '\n'
    case 'hr': return '---'
    case 'li': return '- ' + value
    case 'ol': {
      let index = 0
      return value.replace(/^- /gm, () => ++index + '. ')
    }
    case 'strong': return '**' + value + '**'
    case 'em': return '*' + value + '*'
    case 'blockquote': return value.replace(/^/gm, '> ')
    case 'code': return value.includes('\n') ? '```\n' + value + '```' : '`' + value + '`'
    case 'a': return '[' + value + '](' + props.href + ')'
    default: throw Error('AI 模板暂不支持标签 ' + type)
  }
}

export { jsx as jsxs }
