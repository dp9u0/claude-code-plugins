export type RewriteTier = '1' | '2'

export type PendingDraft = { text: string; tier: RewriteTier }

declare module 'claude-code' {
  interface PluginState {
    'prompt-rewrite': { isRewriting: boolean; pendingDraft: PendingDraft | null }
  }
}
