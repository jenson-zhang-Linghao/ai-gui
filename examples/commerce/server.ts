import { createHtmlRenderer } from '@linghao-ai/mdui/ssr'
import { countTokens } from 'gpt-tokenizer/encoding/o200k_base'
import type { Page } from '@linghao-ai/mdui'
import { createMiddleware, createSession as startSession } from '../../packages/mdui/dist/server.js'
import { commerce } from './app'
import { Human } from './theme'

const html = createHtmlRenderer(Human)
function metrics(_page: Page, markdown: string, html: string) {
  return { html: countTokens(html), markdown: countTokens(markdown) }
}

export const createSession = () => startSession(commerce, { metrics, html })

export const middleware = (basePath?: string) => createMiddleware(commerce, {
  basePath,
  metrics, html,
  redirects: { '/frames/orders': '/orders?view=iframe', '/frames/orders-cross': '/orders?view=iframe' },
})
