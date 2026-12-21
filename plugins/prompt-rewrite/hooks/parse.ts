export type Tier = '1' | '2' | 'u' | 'c'

export interface ParsedMarker {
  /** Draft with the marker stripped, trailing whitespace trimmed. */
  draft: string
  /** The submitted text as typed. */
  raw: string
  tier: Tier
}

const MARKERS = ['rwu', 'rwc', 'rw2', 'rw1'] as const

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
  return marker === 'rwu' ? 'u' : marker === 'rwc' ? 'c' : marker === 'rw2' ? '2' : '1'
}
