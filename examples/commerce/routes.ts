import { manifest } from './pages/menu.page'

export { manifest }
export const { paths, routes, knownPath, markdown, menuMarkdown } = manifest
export type Path = keyof typeof routes
