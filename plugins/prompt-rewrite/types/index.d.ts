export type RewriteTier = 'a' | 'b'

export type PendingDraft = { text: string; tier: RewriteTier }

declare module 'claude-code' {
  interface PluginState {
    'prompt-rewrite': {
      isRewriting: boolean
      pendingDraft: PendingDraft | null
      bypassOnce: boolean
    }
  }
}
