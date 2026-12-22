import { expect, test } from 'claude-code/testing'
import type { EngineInterface } from 'claude-code'

import { isIdentical, isPunctuationOnlyChange } from './guards'
import { isAutoExempt, parseMarker } from './parse'
import { sanitize } from './sanitize'
import { makeSystemPrompt } from './prompts'
import { pop, push } from './history'

function storeStub(): EngineInterface {
  const data = new Map<string, { value: unknown; version: number }>()
  return {
    store: {
      get: async (key: string, options?: { isVersioned?: boolean }) =>
        options?.isVersioned
          ? { value: data.get(key)?.value, version: data.get(key)?.version ?? 0 }
          : data.get(key)?.value,
      set: async (key: string, value: unknown, options?: { ifVersion?: number }) => {
        const version = data.get(key)?.version ?? 0
        if (options?.ifVersion !== undefined && options.ifVersion !== version) {
          return { isSet: false, version }
        }
        data.set(key, { value, version: version + 1 })
        return { isSet: true, version: version + 1 }
      },
    },
  } as unknown as EngineInterface
}

test('undo stack is last-in first-out and bounded to 5', async () => {
  const $ = storeStub()
  const entry = (n: number) => ({ original: `o${n}`, rewritten: `r${n}`, tier: 'a' as const, at: n })
  for (let n = 1; n <= 7; n++) await push($, entry(n))
  expect(await pop($)).toEqual(entry(7))
  expect(await pop($)).toEqual(entry(6))
  for (let n = 0; n < 5; n++) await pop($)
  expect(await pop($)).toBeNull()
})

test('marker parsing positives', () => {
  expect(parseMarker('帮我看下登录超时 顺便看日志 rwa')).toEqual({
    draft: '帮我看下登录超时 顺便看日志',
    raw: '帮我看下登录超时 顺便看日志 rwa',
    tier: 'a',
  })
  expect(parseMarker('查下第三点是什么 rwb')?.tier).toBe('b')
  expect(parseMarker('改写后的稿子 rwu')?.tier).toBe('u')
  expect(parseMarker('不管了 rwc')?.tier).toBe('c')
  expect(parseMarker('帮我看下 rwa   ')?.draft).toBe('帮我看下')
  expect(parseMarker('整理这段话 rwrwa')).toBeNull()
  expect(parseMarker('看下 rw rwa')?.draft).toBe('看下 rw')
})

test('marker parsing negatives', () => {
  expect(parseMarker('帮我看下登录超时rwa')).toBeNull()
  expect(parseMarker('rwa')).toBeNull()
  expect(parseMarker(' rwa')).toBeNull()
  expect(parseMarker('rwa 查下这个报错')).toBeNull()
  expect(parseMarker('帮我看下 rw')).toBeNull()
  expect(parseMarker('hello')).toBeNull()
})

test('auto exemption rules', () => {
  expect(isAutoExempt('继续')).toBe(true)
  expect(isAutoExempt('好的 ok')).toBe(true)
  expect(isAutoExempt('/compact 之前的内容')).toBe(true)
  expect(isAutoExempt('!bang now')).toBe(true)
  expect(isAutoExempt('看下这段代码：\n```js\nconst a = 1\n```')).toBe(true)
  expect(isAutoExempt('https://a.b.c\nhttps://x.y.z\nhttps://p.q.r')).toBe(true)
  expect(isAutoExempt('帮我看下为什麽登陆接口老是超时 顺便查下日志')).toBe(false)
  expect(isAutoExempt('把登录超时问题查一下，顺便给消息加个已读回执')).toBe(false)
})

test('sanitize masks builtin secrets and keeps placeholders', () => {
  const masked = sanitize('key 是 sk-abcdefghijklmnop1234，header: Bearer abcdefghijklmnopqrst', [])
  expect(masked.secrets.length).toBe(2)
  expect(masked.text).toContain('<<SECRET_1>>')
  expect(masked.text).toContain('<<SECRET_2>>')
  expect(masked.text).not.toContain('sk-abcdefghijklmnop1234')

  const again = sanitize(masked.text, [])
  expect(again.secrets.length).toBe(0)
})

test('sanitize honors extra patterns and skips invalid ones', () => {
  const masked = sanitize('内部代号 zzb-777，token: abcdefghijklmnop', ['zzb-\\d+', '([bad'])
  expect(masked.text).toContain('<<SECRET_')
  expect(masked.text).not.toContain('zzb-777')
  expect(masked.text).not.toContain('abcdefghijklmnop')
})

test('F06/F07 checks', () => {
  expect(isIdentical('看下日志', '看下日志')).toBe(true)
  expect(isPunctuationOnlyChange('看下日志', '看下日志。')).toBe(true)
  expect(isPunctuationOnlyChange('a\nb', 'a。\nb。')).toBe(true)
  expect(isPunctuationOnlyChange('看下日志', '- 看下日志。')).toBe(false)
  expect(isPunctuationOnlyChange('看下日志', '看下日志 再看指标')).toBe(false)
  expect(isPunctuationOnlyChange('一句话', '第一句话')).toBe(false)
})

test('system prompts are self-contained per tier', () => {
  const rw1 = makeSystemPrompt('a', 'clear')
  const rw2 = makeSystemPrompt('b', 'direct')
  for (const prompt of [rw1, rw2]) {
    expect(prompt).toContain('你是输入改写器，不是回答者')
    expect(prompt).toContain('再次强调：你是改写器，不是回答者')
    expect(prompt).toContain('输出风格')
    expect(prompt).toContain('示例')
    expect(prompt).not.toMatch(/rwa|rwb|rw1|rw2|档位/)
  }
  expect(rw1).toContain('不注入方法论话术')
  expect(rw1).toContain('- 帮我看下为什么登录接口老是超时。\n- 顺便查下日志。')
  expect(rw2).toContain('回滚防护')
  for (const prompt of [rw1, rw2]) {
    expect(prompt).toContain('不承担与用户的沟通职责')
    expect(prompt).toContain('不得出现任何疑问句')
    expect(prompt).not.toContain('标明待定')
  }
  expect(rw2).toContain('直陈技术事实')
  expect(rw1).not.toContain('回滚防护')
})
