import { atom, read, update } from 'claude-code'
import type { EngineInterface, ModelCompleteResult, ModelTextBlock, Register } from 'claude-code'

import { buildConversationContext, buildRewriteRulesContext, buildRuleFilesContext } from './context'
import { isIdentical, isPunctuationOnlyChange } from './guards'
import { isAutoExempt, parseMarker } from './parse'
import { makeSystemPrompt, type Style } from './prompts'
import { pop, push } from './history'
import { sanitize } from './sanitize'
import type { PendingDraft, RewriteTier } from '../types'

const isRewritingRef = { plugin: 'prompt-rewrite', key: 'isRewriting' } as const
const pendingDraftRef = { plugin: 'prompt-rewrite', key: 'pendingDraft' } as const
const bypassOnceRef = { plugin: 'prompt-rewrite', key: 'bypassOnce' } as const
const isRewriting = atom(isRewritingRef, false)
const pendingDraft = atom(pendingDraftRef, null as PendingDraft | null)
const bypassOnce = atom(bypassOnceRef, false)

const BAR_KEY = 'rw-status'
const SETTLE_STEP_MS = 25
const SETTLE_BUDGET_MS = 400
const PROGRESS_TICK_MS = 1000
const SPINNER = ['✽', '✻', '✷', '✶', '✳']
const SPINNER_WORDS = ['Sautéing', 'Simmering', 'Whisking', 'Kneading', 'Marinating', 'Plating']

function durationText(seconds: number): string {
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

function clockText(epochMs: number): string {
  const d = new Date(epochMs)
  const h = String(d.getHours()).padStart(2, '0')
  const m = String(d.getMinutes()).padStart(2, '0')
  return `${h}:${m}`
}

interface Config {
  auto: 'off' | 'level-a' | 'level-b'
  style: Style
  timeoutMs: number
}

const REWRITE_MODEL = 'haiku'
const REWRITE_EFFORT = 'low'

let controller: AbortController | null = null
let canceled = false
let watching = false
let dirty = false
let activeRaw = ''
let startedAt = 0
let elapsedTick = 0
let ticker: { cancel(): void } | null = null
let spinnerWord = SPINNER_WORDS[0]
let config: Config = {
  auto: 'off',
  style: 'clear',
  timeoutMs: 90000,
}

export const register: Register = (on, options) => {
  config = options as unknown as Config

  on('prompt.edit', ($, e, next) => {
    if (watching) dirty = true
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.command || e.isMeta) return next(e)
    if (e.origin.kind !== 'composer' && e.origin.kind !== 'bridge') return next(e)
    const drop = await route($, e.text)
    return drop === null ? next(e) : { drop }
  }).catch(($, e, next) => next(e))

  on('session.start', async ($, e, next) => {
    const pend = await read($, pendingDraft)
    const busy = await read($, isRewriting)
    if (busy || pend) {
      await update($, isRewriting, () => false)
      await update($, pendingDraft, () => null)
      if (pend) {
        const box = await $.prompt.read()
        if (box.text === '' || box.text === pend.text) {
          await $.prompt.fill({ text: pend.text, mode: 'replace' })
          $.ui.toast('Rewrite interrupted by reload; draft restored')
        }
      }
    }
    return next(e)
  })

}

/**
 * Shared dispatcher for submitted text. Resolves null when the submission
 * passes through, else the drop reason shown to the user.
 */
async function route($: EngineInterface, text: string): Promise<string | null> {
  const parsed = parseMarker(text)
  if (!parsed) {
    // Auto mode: unmarked drafts may be rewritten without a marker.
    if (config.auto === 'off') return null
    const autoBusy = await read($, isRewriting)
    if (autoBusy) return null // F04: while rewriting, unmarked input passes as-is
    const bypass = await read($, bypassOnce)
    if (bypass) {
      await update($, bypassOnceRef, () => false)
      return null // the draft right after an rwu restore passes untouched
    }
    if (isAutoExempt(text)) return null
    const tier: RewriteTier = config.auto === 'level-b' ? 'b' : 'a'
    void startRewrite($, { text: text.trimEnd(), tier }, text, 'auto')
    return `Auto-rewriting the draft (rw${tier}) and sending it`
  }
  const busy = await read($, isRewriting)
  if (parsed.tier === 'c') {
    if (!busy) {
      $.ui.toast('Nothing to cancel')
      return 'Nothing to cancel'
    }
    cancelRewrite()
    void (async () => {
      const settled = await waitForSettle($, text)
      if (!settled) return
      const pend = await read($, pendingDraft)
      await $.prompt.fill({ text: pend ? pend.text : parsed.draft, mode: 'replace' })
    })()
    return 'Canceling the rewrite'
  }
  if (busy) {
    $.ui.toast('Rewrite in progress — submit rwc to cancel, or wait')
    return 'Rewrite in progress — submit rwc to cancel, or wait'
  }
  if (parsed.tier === 'u') {
    void restore($, parsed.raw)
    return 'Restoring the original draft'
  }
  void startRewrite($, { text: parsed.draft, tier: parsed.tier }, parsed.raw)
  return 'Rewriting the draft — it will return to the prompt box'
}

/** The idle band draws no row; markers are the only entry. */
function cancelRewrite(): void {
  canceled = true
  controller?.abort()
}

async function restore($: EngineInterface, raw: string): Promise<void> {
  const settled = await waitForSettle($, raw)
  if (!settled) {
    $.ui.toast('Prompt box changed, undo discarded')
    return
  }
  const entry = await pop($)
  if (!entry) {
    // Empty stack: strip the marker so Enter sends the original draft.
    const parsed = parseMarker(raw)
    const filled = await fillGuarded($, parsed ? parsed.draft : raw, raw)
    if (filled) {
      $.ui.toast('Nothing to undo')
      await update($, bypassOnceRef, () => true)
    }
    return
  }
  const filled = await fillGuarded($, entry.original, raw)
  if (filled) {
    $.ui.toast('Original restored')
    await update($, bypassOnceRef, () => true)
  }
}

async function startRewrite(
  $: EngineInterface,
  draft: { text: string; tier: RewriteTier },
  raw: string,
  via: 'marker' | 'auto' = 'marker',
): Promise<void> {
  const held = await $.state.get(isRewritingRef)
  if (held.value) return
  const claim = await $.state.set(isRewritingRef, true, { ifVersion: held.version })
  if (!claim.isSet) return
  canceled = false
  dirty = false
  watching = true
  activeRaw = raw
  controller = new AbortController()
  startedAt = await $.clock.now()
  await update($, pendingDraft, () => ({ text: draft.text, tier: draft.tier }))
  elapsedTick = 0
  spinnerWord = SPINNER_WORDS[Math.floor(Math.random() * SPINNER_WORDS.length)]
  const statusLine = (): void => {
    void (async () => {
      const now = await $.clock.now()
      const glyph = SPINNER[elapsedTick % SPINNER.length]
      $.ui.toast(
        `rw${draft.tier} ${glyph} ${spinnerWord} for ${durationText(elapsedTick)} · ${clockText(now)}`,
        { place: 'bar', key: BAR_KEY },
      )
    })()
  }
  statusLine()
  ticker = $.clock.every(PROGRESS_TICK_MS, () => {
    elapsedTick += 1
    statusLine()
  })
  try {
    await runRewrite($, draft, via)
  } finally {
    watching = false
    controller = null
    ticker?.cancel()
    ticker = null
    await update($, pendingDraft, () => null)
    await update($, isRewriting, () => false)
    $.ui.toast(undefined, { place: 'bar', key: BAR_KEY })
  }
}

async function runRewrite(
  $: EngineInterface,
  draft: { text: string; tier: RewriteTier },
  via: 'marker' | 'auto',
): Promise<void> {
  const masked = sanitize(draft.text)
  let prompt = masked.text
  const systemBlocks: ModelTextBlock[] = [
    { text: makeSystemPrompt(draft.tier, config.style), cache: true },
  ]
  if (draft.tier === 'b') {
    const [conversation, rules, rewriteRules] = await Promise.all([
      buildConversationContext($),
      buildRuleFilesContext($),
      buildRewriteRulesContext($),
    ])
    if (rewriteRules) {
      systemBlocks.push({ text: `REWRITE_RULES:\n${rewriteRules}`, cache: true })
    }
    if (rules) {
      systemBlocks.push({ text: `USER_RULES:\n${rules}`, cache: true })
    }
    prompt =
      (conversation ? `<context>\n${conversation}\n</context>\n` : '') +
      `<draft>\n${masked.text}\n</draft>`
  }

  let result: ModelCompleteResult
  $.ui.toast(`rw${draft.tier} · calling model`, { place: 'bar', key: BAR_KEY })
  try {
    result = await $.model.complete(
      {
        model: REWRITE_MODEL,
        effort: REWRITE_EFFORT,
        system: systemBlocks,
        prompt,
        maxTokens: 4096,
        timeoutMs: config.timeoutMs,
      },
      { signal: controller?.signal },
    )
  } catch {
    $.ui.toast('Rewrite failed (call-error); original draft restored')
    await restoreOriginal($, draft.text)
    return
  }

  if (!result.isAnswered) {
    if (result.reason === 'aborted') {
      $.ui.toast(canceled ? 'Rewrite canceled' : 'Rewrite failed (timeout); original draft restored')
    } else if (result.reason === 'api-error') {
      $.ui.toast(`Rewrite failed (status ${result.status ?? 'unknown'}); original draft restored`)
    } else {
      $.ui.toast(`Rewrite failed (${String(result.reason)}); original draft restored`)
    }
    await restoreOriginal($, draft.text)
    return
  }

  const rewritten = result.text.trim()
  if (!rewritten) {
    $.ui.toast('Rewrite failed (empty-reply); original draft restored')
    await restoreOriginal($, draft.text)
    return
  }

  const noChange =
    isIdentical(draft.text, rewritten) || isPunctuationOnlyChange(draft.text, rewritten)
  const finalText = noChange ? draft.text : rewritten

  const box = await $.prompt.read()
  if (dirty || (box.text !== '' && box.text !== activeRaw)) {
    if (via === 'auto') {
      // The person typed meanwhile: fall back to review instead of sending.
      const filled = await $.prompt.fill({ text: finalText, mode: 'replace' })
      if (!filled.isFilled) $.ui.toast('Prompt box busy, rewrite not filled')
      return
    }
    $.ui.toast('Draft changed, rewrite discarded')
    return
  }

  if (via === 'auto') {
    await $.prompt.submit({ text: finalText, asUser: true })
    // The drop put the raw draft back in the box; clear it so Enter does not
    // resend the unrewritten text.
    const boxNow = await $.prompt.read()
    if (boxNow.text === activeRaw) {
      await $.prompt.fill({ text: '', mode: 'replace' })
    }
  } else {
    const filled = await $.prompt.fill({ text: finalText, mode: 'replace' })
    if (!filled.isFilled) {
      $.ui.toast('Prompt box busy, rewrite not filled')
      return
    }
  }
  if (noChange) {
    $.ui.toast('No rewrite needed, passed as-is')
    return
  }
  const seconds = ((await $.clock.now()) - startedAt) / 1000
  $.ui.toast(`rw${draft.tier} done in ${seconds.toFixed(1)}s`)
  const assumptions = finalText.match(/（假定[：:]/g)?.length ?? 0
  if (assumptions > 0) {
    $.ui.toast(
      `${assumptions} assumption(s) marked with （假定：…） — review them`,
    )
  }
  await push($, {
    original: draft.text,
    rewritten: finalText,
    tier: draft.tier,
    at: await $.clock.now(),
  })
  if (masked.secrets.length > 0) {
    $.ui.toast(
      `${masked.secrets.length} secret(s) replaced with <<SECRET_n>> placeholders — restore them manually`,
    )
  }
}

/** Puts the original draft back, unless the box has since left it. */
async function restoreOriginal($: EngineInterface, original: string): Promise<void> {
  const box = await $.prompt.read()
  if (box.text === '' || box.text === activeRaw) {
    const filled = await $.prompt.fill({ text: original, mode: 'replace' })
    if (!filled.isFilled) $.ui.toast('Prompt box busy, rewrite not filled')
  }
}

async function fillGuarded($: EngineInterface, text: string, raw: string): Promise<boolean> {
  const box = await $.prompt.read()
  if (box.text !== '' && box.text !== raw) {
    $.ui.toast('Draft changed, rewrite discarded')
    return false
  }
  const filled = await $.prompt.fill({ text, mode: 'replace' })
  if (!filled.isFilled) $.ui.toast('Prompt box busy, rewrite not filled')
  return filled.isFilled
}

/** Waits for the box to settle on the submitted raw text or empty after a drop. */
async function waitForSettle($: EngineInterface, raw: string): Promise<boolean> {
  for (let waited = 0; waited < SETTLE_BUDGET_MS; waited += SETTLE_STEP_MS) {
    const box = await $.prompt.read()
    if (box.text === '' || box.text === raw) return true
    await $.clock.sleep(SETTLE_STEP_MS)
  }
  const box = await $.prompt.read()
  return box.text === '' || box.text === raw
}

