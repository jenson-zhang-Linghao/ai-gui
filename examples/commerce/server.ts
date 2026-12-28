import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { countTokens } from 'gpt-tokenizer/encoding/o200k_base'
import type { Page } from 'ai-gui'
import { createMiddleware, createSession as startSession } from 'ai-gui/server'
import { createAgent as createPiAgent } from '../shared/adapters/pi-agent'
import { commerce } from './app'
import { Human } from './theme'

function metrics(page: Page, markdown: string) {
  const html = renderToStaticMarkup(React.createElement(Human, { page: { ...page, background: undefined } }))
  return { html: countTokens(html), markdown: countTokens(markdown) }
}

export const createSession = () => startSession(commerce, { metrics })

type PiOptions = Parameters<typeof createPiAgent>
export function createAgent(session: PiOptions[0], publish: PiOptions[1], config?: PiOptions[2], stream?: PiOptions[3]) {
  return createPiAgent(session, publish, config, stream, '禁止擅自付款。')
}

export const middleware = () => createMiddleware(commerce, {
  metrics, agent: createAgent,
  redirects: { '/frames/orders': '/orders?view=iframe', '/frames/orders-cross': '/orders?view=iframe' },
})
