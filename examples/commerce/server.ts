import { createHtmlRenderer } from '@linghao-ai/ai-gui/ssr'
import { countTokens } from 'gpt-tokenizer/encoding/o200k_base'
import type { Page } from '@linghao-ai/ai-gui'
import { createMiddleware, createSession as startSession } from '../../packages/ai-gui/dist/server.js'
import { commerce } from './app'
import { Human } from './theme'

const html = createHtmlRenderer(Human)
function metrics(_page: Page, markdown: string, html: string) {
  return { html: countTokens(html), markdown: countTokens(markdown) }
}

export const createSession = () => startSession(commerce, { metrics, html })

export const middleware = () => createMiddleware(commerce, {
  metrics, html,
  redirects: { '/frames/orders': '/orders?view=iframe', '/frames/orders-cross': '/orders?view=iframe' },
})
