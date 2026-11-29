// ⑨ 氏名は学校の中だけに置く（設計図：docs/設計_氏名は学校の中だけ.md）。通信しない部分。テストあり。
//
// 学校の GAS「マンダラ通行証」は、「学校のアカウントで入る」のリンクの # のうしろに、
// 「名前の鍵（本人の印の先頭16文字）→ 氏名」の表（名前の表）を乗せて渡す。
// アプリは、それをこのブラウザの中だけに覚え（localStorage）、画面に名前を出すときに名前の鍵から氏名に直す。
// 氏名は Supabase にも、ブラウザどうしの通信（「〇〇 入力中」）にも乗せない。乗せるのは名前の鍵だけ。

import type { Session } from '@supabase/supabase-js'

/** このブラウザに覚えておく名前の表の名前 */
export const ROSTER_STORAGE_KEY = 'mandala-roster'

/** 名前の鍵 → 氏名 */
export type Roster = Record<string, string>

const NAME_KEY_RE = /^[0-9a-f]{16}$/
const NAME_MAX = 40

/** 名前の鍵の形か */
export function isNameKey(k: unknown): k is string {
  return typeof k === 'string' && NAME_KEY_RE.test(k)
}

/** 形の正しいものだけを残す */
export function cleanRoster(raw: unknown): Roster {
  const out: Roster = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (isNameKey(k) && typeof v === 'string' && v.trim() !== '') out[k] = v.trim().slice(0, NAME_MAX)
  }
  return out
}

function fromBase64Url(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))
}

/** 戻ってきたアドレスの # のうしろから名前の表を取り出す（なければ null） */
export function rosterFromHash(hash: string): Roster | null {
  const h = hash.startsWith('#') ? hash.slice(1) : hash
  const raw = new URLSearchParams(h).get('roster')
  if (!raw) return null
  try {
    return cleanRoster(JSON.parse(fromBase64Url(raw)))
  } catch {
    return null
  }
}

let cache: Roster | null = null

/** このブラウザに覚えた名前の表 */
export function loadRoster(): Roster {
  if (cache) return cache
  try {
    cache = cleanRoster(JSON.parse(localStorage.getItem(ROSTER_STORAGE_KEY) ?? '{}'))
  } catch {
    cache = {}
  }
  return cache
}

/** 名前の表を覚える（ログインのたびに新しくする） */
export function saveRoster(r: Roster): void {
  cache = cleanRoster(r)
  try {
    localStorage.setItem(ROSTER_STORAGE_KEY, JSON.stringify(cache))
  } catch {
    // 覚えられなくても、この画面を開いているあいだは使える
  }
}

/** 名前の表を消す（ログアウトしたとき・学校のアカウントでない人が入ったとき） */
export function clearRoster(): void {
  cache = {}
  try {
    localStorage.removeItem(ROSTER_STORAGE_KEY)
  } catch {
    // 何もしない
  }
}

/** 名前の鍵から氏名を引く。表にないときは、代わりの名前（仮の名前・ニックネーム）を返す */
export function nameFor(nameKey: string | null | undefined, fallback: string, roster: Roster = loadRoster()): string {
  return isNameKey(nameKey) && roster[nameKey] ? roster[nameKey] : fallback
}

/** ログイン中の人の名前の鍵（学校のアカウントで入った人だけ。Supabase の係が app_metadata.name_key に入れる） */
export function nameKeyOf(session: Session | null): string | null {
  const k = (session?.user.app_metadata as { name_key?: unknown } | undefined)?.name_key
  return isNameKey(k) ? k : null
}

/** 名簿にいる人か（名前の表に、自分の名前の鍵がある） */
export function inRoster(session: Session | null, roster: Roster = loadRoster()): boolean {
  const k = nameKeyOf(session)
  return k !== null && !!roster[k]
}
