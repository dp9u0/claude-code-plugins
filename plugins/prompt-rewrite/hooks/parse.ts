export type Tier = 'a' | 'b' | 'u' | 'c'

export interface ParsedMarker {
  /** Draft with the marker stripped, trailing whitespace trimmed. */
  draft: string
  /** The submitted text as typed. */
  raw: string
  tier: Tier
}

const MARKERS = ['rwu', 'rwc', 'rwb', 'rwa'] as const

/**
 * Parses a rewrite marker at the end of the submitted text.
 *
 * The marker must be the last token (trailing whitespace ignored), preceded
 * by whitespace, with non-empty content before it. Everything else returns
 * null and the text passes through untouched.
 */
export function parseMarker(text: string): ParsedMarker | null {
  if (!/\s/.test(text)) return null
  const trimmed = text.trimEnd()
  for (const marker of MARKERS) {
    if (!trimmed.endsWith(marker)) continue
    const head = trimmed.slice(0, -marker.length)
    if (!/\s$/.test(head)) return null
    if (!head.trim()) return null
    return { draft: head.trimEnd(), raw: text, tier: markerToTier(marker) }
  }
  return null
}

function markerToTier(marker: (typeof MARKERS)[number]): Tier {
  return marker === 'rwu' ? 'u' : marker === 'rwc' ? 'c' : marker === 'rwb' ? 'b' : 'a'
}

/**
 * Auto-rewrite exemption: drafts that pass through untouched when auto mode
 * is on — short acknowledgements, slash/bang commands, anything with a code
 * fence, and drafts dominated by URLs, paths, JSON or stack frames.
 */
export function isAutoExempt(text: string): boolean {
  const trimmed = text.trim()
  if (trimmed.length < 8) return true
  if (trimmed.startsWith('/') || trimmed.startsWith('!')) return true
  if (text.includes('```')) return true
  return nonProseRatio(text) > 0.6
}

function nonProseRatio(text: string): number {
  const lines = text
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean)
  if (lines.length === 0) return 0
  const nonProse = lines.filter(
    line =>
      /^https?:\/\//i.test(line) ||
      /^[A-Za-z]:?[\\/][^\s]+$/.test(line) ||
      /^[{["].*[}\]"]$/.test(line) ||
      /\bat .+:\d+/.test(line),
  ).length
  return nonProse / lines.length
}
