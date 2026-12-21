/** True when the rewrite came back byte-identical: nothing was rewritten. */
export function isIdentical(original: string, rewritten: string): boolean {
  return original === rewritten
}

/**
 * True when the rewrite only moved inline punctuation or spaces: the line
 * count is unchanged, no list structure was added, and stripping inline
 * punctuation, symbols and whitespace leaves both texts equal. Such a result
 * must not replace the original bytes.
 */
export function isPunctuationOnlyChange(original: string, rewritten: string): boolean {
  if (original === rewritten) return false
  if (original.split('\n').length !== rewritten.split('\n').length) return false
  if (countedListLines(rewritten) > countedListLines(original)) return false
  return stripInline(original) === stripInline(rewritten)
}

function countedListLines(text: string): number {
  return text.split('\n').filter(line => /^\s*(?:[-*+]|\d+[.)])\s+/.test(line)).length
}

function stripInline(text: string): string {
  return text.replace(/[\s\p{P}\p{S}]/gu, '')
}
