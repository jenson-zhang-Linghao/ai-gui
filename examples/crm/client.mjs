import { MarkdownBrowser } from '@linghao-ai/markdown-browser'

const browser = new MarkdownBrowser({
  url: 'http://127.0.0.1:' + (process.env.PORT ?? 5194),
  basePath: '/ai/crm',
})

console.log(await browser.read())
console.log(await browser.open('/customers'))
const result = await browser.submit(2, { name: '李艾' })
if (!result.ok) throw Error(result.message)
console.log(result.message)
console.log(result.page.markdown)
