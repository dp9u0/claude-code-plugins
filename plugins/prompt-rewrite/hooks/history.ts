import type { EngineInterface } from 'claude-code'

import type { RewriteTier } from '../types'

export interface UndoEntry {
  original: string
  rewritten: string
  tier: RewriteTier
  at: number
}

const KEY = 'undoStack'
const MAX_ENTRIES = 5

/** Pushes an entry onto the undo stack, keeping at most the newest 5. */
export async function push($: EngineInterface, entry: UndoEntry): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const held = await $.store.get(KEY, { isVersioned: true })
    const stack = Array.isArray(held.value) ? [...(held.value as UndoEntry[])] : []
    stack.push(entry)
    while (stack.length > MAX_ENTRIES) stack.shift()
    const { isSet } = await $.store.set(KEY, stack, { ifVersion: held.version })
    if (isSet) return
  }
}

/** Pops the newest entry off the undo stack, or null when it is empty. */
export async function pop($: EngineInterface): Promise<UndoEntry | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const held = await $.store.get(KEY, { isVersioned: true })
    const stack = Array.isArray(held.value) ? [...(held.value as UndoEntry[])] : []
    const top = stack.pop()
    if (!top) return null
    const { isSet } = await $.store.set(KEY, stack, { ifVersion: held.version })
    if (isSet) return top
  }
  return null
}
