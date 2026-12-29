import { MarkdownBrowser } from '@linghao-ai/markdown-browser'

const browser = new MarkdownBrowser({
  url: 'http://127.0.0.1:' + (process.env.PORT ?? 4173),
  basePath: process.env.MDUI_BASE_PATH,
})
console.log(await browser.read())
console.log(await browser.open('/stock'))
const result = await browser.click(1)
if (!result.ok) throw Error(result.message)
console.log(result.page.markdown)
