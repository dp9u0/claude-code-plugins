export interface Masked {
  text: string
  secrets: string[]
}

const BUILTIN: RegExp[] = [
  /sk-[A-Za-z0-9_-]{16,}/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi,
  /\b(?:password|passwd|pwd|secret|token|api[-_]?key)\s*[:=]\s*\S+/gi,
]

/**
 * Replaces secrets with <<SECRET_n>> placeholders before the draft goes to
 * the model. Placeholders are kept in the filled-back draft; the mapping
 * never leaves this session's memory.
 */
export function sanitize(text: string): Masked {
  const secrets: string[] = []
  let out = text
  for (const pattern of BUILTIN) {
    out = out.replace(pattern, match => {
      if (match.includes('<<SECRET_')) return match
      secrets.push(match)
      return `<<SECRET_${secrets.length}>>`
    })
  }
  return { text: out, secrets }
}
