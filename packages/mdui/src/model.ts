import type { Page } from './components/index.js'
import type { RequestTrace } from '@linghao-ai/markdown-browser'
export type { Page, Control } from './components/index.js'

export type Entry = { id: number; time: number; command: string; message: string; ok: boolean; ms: number; source: string; note?: boolean }
export type Round = {
  mode: 'full' | 'delta' | 'receipt'
  reply: string
  result?: string
  markdown: string; commands: string[]; tokens: number; input?: number; output?: number; cut?: string
}
export type AgentStatus = {
  requests?: RequestTrace[]
  runtime: string; outcome?: 'executed' | 'pending' | 'info' | 'ask' | 'error'; rounds: Round[]; model: string; ready: boolean; running: boolean; calls: number; tokens: number; started?: number }
export type Snapshot = {
  version: number; page: Page; markdown: string
  tokens: { html: number; markdown: number }
  entries: Entry[]; stats: { total: number; success: number; ms: number }
}
