import { createMiddleware } from '@linghao-ai/mdui/server'
import { createHtmlRenderer } from '@linghao-ai/mdui/ssr'
import { filesApp } from './app'

export const middleware = () => createMiddleware(filesApp, { html: createHtmlRenderer(), redirects: { '/': '/files' } })
