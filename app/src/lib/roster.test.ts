import { beforeEach, describe, expect, it } from 'vitest'
import type { Session } from '@supabase/supabase-js'
import { clearRoster, cleanRoster, inRoster, loadRoster, nameFor, nameKeyOf, rosterFromHash, saveRoster } from './roster'

const K1 = 'abcd1234abcd1234'
const K2 = 'feed9999feed9999'

// GAS の Utilities.base64EncodeWebSafe（UTF-8）と同じ形にする
function toHashValue(obj: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(obj))
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

const session = (meta: object) => ({ user: { app_metadata: meta } }) as unknown as Session

describe('名前の表（⑨）', () => {
  beforeEach(() => clearRoster())

  it('# のうしろから名前の表を取り出す（日本語の氏名も）', () => {
    const r = rosterFromHash(`#ticket=a.b&roster=${toHashValue({ [K1]: 'ダミー A', [K2]: 'ダミー先生' })}`)
    expect(r).toEqual({ [K1]: 'ダミー A', [K2]: 'ダミー先生' })
  })

  it('名前の表がないとき・壊れているときは null', () => {
    expect(rosterFromHash('#ticket=a.b')).toBeNull()
    expect(rosterFromHash('#roster=%%%')).toBeNull()
  })

  it('形のちがう鍵や空の名前は捨てる。長すぎる名前は切る', () => {
    expect(cleanRoster({ [K1]: ' ダミー ', bad: 'x', [K2]: '', ['0123456789abcdef']: 'あ'.repeat(50) })).toEqual({
      [K1]: 'ダミー',
      ['0123456789abcdef']: 'あ'.repeat(40),
    })
    expect(cleanRoster(null)).toEqual({})
  })

  it('覚えた表から、名前の鍵で氏名を引く。表にないときは代わりの名前', () => {
    saveRoster({ [K1]: 'ダミー A' })
    expect(loadRoster()).toEqual({ [K1]: 'ダミー A' })
    expect(nameFor(K1, '学校の生徒 abcd')).toBe('ダミー A')
    expect(nameFor(K2, '学校の先生 feed')).toBe('学校の先生 feed')
    expect(nameFor(null, 'ニックネーム')).toBe('ニックネーム')
  })

  it('消すと、もう引けない', () => {
    saveRoster({ [K1]: 'ダミー A' })
    clearRoster()
    expect(nameFor(K1, '学校の生徒 abcd')).toBe('学校の生徒 abcd')
  })

  it('ログイン中の人の名前の鍵と、名簿にいるか', () => {
    saveRoster({ [K1]: 'ダミー A' })
    expect(nameKeyOf(session({ name_key: K1 }))).toBe(K1)
    expect(nameKeyOf(session({}))).toBeNull()
    expect(inRoster(session({ name_key: K1 }))).toBe(true)
    expect(inRoster(session({ name_key: K2 }))).toBe(false)
    expect(inRoster(null)).toBe(false)
  })
})
