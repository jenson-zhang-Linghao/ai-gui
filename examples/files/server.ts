import { createMiddleware } from '@linghao-ai/mdui/server'
import { createHtmlRenderer } from '@linghao-ai/mdui/ssr'
import { filesApp } from './app'

export const middleware = (basePath?: string) => createMiddleware(filesApp, { basePath, html: createHtmlRenderer(), redirects: { '/': '/files' } })
