import type { EngineInterface } from 'claude-code'

const ENTRY_LIMIT = 600
const TOTAL_LIMIT = 6000
const RULES_LIMIT = 3000
const REWRITE_RULES_LIMIT = 2000

/**
 * Aggregates the recent conversation as USER:/ASSISTANT: lines, newest last,
 * each entry clipped and the whole bounded. Empty when nothing is readable.
 */
export async function buildConversationContext($: EngineInterface): Promise<string> {
  let rows: unknown
  try {
    rows = await $.session.messages({ last: 20 })
  } catch {
    return ''
  }
  if (!Array.isArray(rows)) return ''
  const lines: string[] = []
  let total = 0
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i] as { role?: string; text?: string }
    const text = (row.text ?? '').trim()
    if (!text) continue
    const clipped = text.length > ENTRY_LIMIT ? `${text.slice(0, ENTRY_LIMIT)}…` : text
    const line = `${row.role === 'assistant' ? 'ASSISTANT' : 'USER'}: ${clipped}`
    if (total + line.length > TOTAL_LIMIT) break
    lines.unshift(line)
    total += line.length
  }
  return lines.join('\n')
}

/**
 * Reads the user's rewrite preference files: ~/.claude/REWRITE.md (global,
 * @ imports resolved one level) plus the project's REWRITE.md when present.
 * These carry preferences about the rewrite itself and outrank USER_RULES.
 * Empty when none is readable.
 */
export async function buildRewriteRulesContext($: EngineInterface): Promise<string> {
  const parts: string[] = []
  const home = await $.env.get('HOME')
  const globalText = await readOptional($, `${home}/.claude/REWRITE.md`)
  if (globalText) parts.push(globalText)
  const projectText = await readOptional($, 'REWRITE.md')
  if (projectText) parts.push(projectText)
  const merged = parts.join('\n\n')
  return merged.length > REWRITE_RULES_LIMIT ? `${merged.slice(0, REWRITE_RULES_LIMIT)}…` : merged
}

/**
 * Reads the user's rule files (global CLAUDE.md with its @ imports resolved
 * one level, plus the project's CLAUDE.md when present) as the source the
 * rewrite may quote established conventions from. Empty when none is readable.
 */
export async function buildRuleFilesContext($: EngineInterface): Promise<string> {
  const parts: string[] = []
  const home = await $.env.get('HOME')
  const globalPath = `${home}/.claude/CLAUDE.md`
  const globalText = await readWithImport($, globalPath)
  if (globalText) parts.push(globalText)
  const projectText = await readOptional($, 'CLAUDE.md')
  if (projectText) parts.push(projectText)
  const merged = parts.join('\n\n')
  return merged.length > RULES_LIMIT ? `${merged.slice(0, RULES_LIMIT)}…` : merged
}

async function readWithImport($: EngineInterface, path: string): Promise<string> {
  const text = await readOptional($, path)
  if (!text) return ''
  const match = text.match(/^@(\S+)\s*$/m)
  if (!match?.[1]) return text
  const imported = await readOptional($, match[1])
  return imported ?? text
}

async function readOptional($: EngineInterface, path: string): Promise<string | null> {
  try {
    return await $.fs.read(await expandHome($, path))
  } catch {
    return null
  }
}

async function expandHome($: EngineInterface, path: string): Promise<string> {
  if (!path.startsWith('~/')) return path
  const home = await $.env.get('HOME')
  return `${home}${path.slice(1)}`
}
