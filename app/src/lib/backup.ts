// 書き出し：「文字だけ」（字下げした文章）と「バックアップ」（ファイルに丸ごと保存・読みこみ）。
// 通信しない部分だけを置く（テストあり）。
//
// バックアップのファイルには、マスの文字・題名・色だけを入れる。
// だれが書いたか・名前・操作の記録・id は入れない（生徒の名前が外に出ないように）。
// 上の段で文字が消されて隠れているユニットも入れない（画面で見えるものだけ）。

import { POSITIONS, type CellPosition } from './grid'
import {
  MAX_DEPTH,
  MAX_TEXT_LENGTH,
  MAX_TITLE_LENGTH,
  createMandala,
  getCell,
  getCenterText,
  getChildUnit,
  getPages,
  getRootUnit,
  setCellText,
  setMandalaColor,
  setTitle,
  type IdFactory,
  type MandalaState,
  type Unit,
} from './mandala'

// ---------------------------------------------------------------------
// 形
// ---------------------------------------------------------------------

/** バックアップのファイルのしるし */
export const BACKUP_FORMAT = 'mandala-hassou-backup'
export const BACKUP_VERSION = 1
/** 読みこめるマスの数の上限（こわれたファイルや、大きすぎるファイルで止まらないように） */
export const MAX_BACKUP_CELLS = 20000
/** 読みこめるファイルの大きさの上限（バイト） */
export const MAX_BACKUP_BYTES = 5 * 1024 * 1024

/** 1つのマス。文字と、その先のテーマ（子ユニット）の中身 */
export interface BackupCell {
  text: string
  /** そのマスを中央にした子ユニット（何も書いていなければ省く） */
  child?: BackupTheme
}

/** 1つのテーマ（同じ中央の枚をまとめたもの）。pages[枚][セル番号-1]、空のマスは null */
export interface BackupTheme {
  pages: (BackupCell | null)[][]
}

export interface BackupFile {
  format: typeof BACKUP_FORMAT
  version: typeof BACKUP_VERSION
  exportedAt: string
  title: string
  color?: string
  root: BackupTheme
}

// ---------------------------------------------------------------------
// マンダラ → バックアップ
// ---------------------------------------------------------------------

function cellText(state: MandalaState, unitId: string, position: CellPosition): string {
  return getCell(state, unitId, position)?.text ?? ''
}

function themeOf(state: MandalaState, base: Unit, seen: Set<string>): BackupTheme {
  const pages: (BackupCell | null)[][] = []
  for (const page of getPages(state, base)) {
    if (seen.has(page.id)) continue
    seen.add(page.id)
    pages.push(
      POSITIONS.map((p) => {
        const text = cellText(state, page.id, p)
        if (text.trim() === '') return null
        const childUnit = getChildUnit(state, page.id, p)
        const child = childUnit && !seen.has(childUnit.id) ? themeOf(state, childUnit, seen) : undefined
        return child && hasContent(child) ? { text, child } : { text }
      }),
    )
  }
  // うしろの空の枚は入れない（1枚目は空でも残す）
  while (pages.length > 1 && pages[pages.length - 1].every((c) => c === null)) pages.pop()
  return { pages }
}

function hasContent(theme: BackupTheme): boolean {
  return theme.pages.some((page) => page.some((c) => c !== null))
}

/** マンダラ1枚を、バックアップの形にする */
export function toBackup(state: MandalaState, now: Date = new Date()): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    title: state.mandala.title,
    ...(state.mandala.color ? { color: state.mandala.color } : {}),
    root: themeOf(state, getRootUnit(state), new Set()),
  }
}

/** バックアップのファイル名（`*.mandala.json`。リポジトリには入らないように .gitignore で止めてある） */
export function backupFileName(title: string, now: Date = new Date()): string {
  const safe = title.replace(/[\\/:*?"<>|\r\n\t]/g, '').trim().slice(0, 40) || 'マンダラ'
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
  return `${safe}_${stamp}.mandala.json`
}

/** バックアップに入っているマスの数 */
export function countBackupCells(theme: BackupTheme): number {
  let n = 0
  for (const page of theme.pages) {
    for (const c of page) {
      if (!c) continue
      n += 1
      if (c.child) n += countBackupCells(c.child)
    }
  }
  return n
}

// ---------------------------------------------------------------------
// ファイル → バックアップ（形を確かめる）
// ---------------------------------------------------------------------

export class BackupError extends Error {}

function bad(): never {
  throw new BackupError('マンダラ発想法のバックアップのファイルではないか、こわれています')
}

function parseTheme(value: unknown, depth: number, counter: { n: number }): BackupTheme {
  if (depth > MAX_DEPTH) bad()
  if (typeof value !== 'object' || value === null) bad()
  const pages = (value as { pages?: unknown }).pages
  if (!Array.isArray(pages) || pages.length === 0 || pages.length > 99) bad()
  return {
    pages: pages.map((page: unknown) => {
      if (!Array.isArray(page) || page.length !== 8) bad()
      return page.map((c: unknown): BackupCell | null => {
        if (c === null) return null
        if (typeof c !== 'object') bad()
        const { text, child } = c as { text?: unknown; child?: unknown }
        if (typeof text !== 'string') bad()
        counter.n += 1
        if (counter.n > MAX_BACKUP_CELLS) {
          throw new BackupError(`マスが多すぎて読みこめません（${MAX_BACKUP_CELLS.toLocaleString()}マスまで）`)
        }
        const t = text.slice(0, MAX_TEXT_LENGTH)
        if (t.trim() === '') return null
        return child === undefined || child === null ? { text: t } : { text: t, child: parseTheme(child, depth + 1, counter) }
      })
    }),
  }
}

/** ファイルの中身（文字）を読んで、バックアップの形かを確かめる */
export function parseBackup(json: string): BackupFile {
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    bad()
  }
  if (typeof value !== 'object' || value === null) bad()
  const v = value as Record<string, unknown>
  if (v.format !== BACKUP_FORMAT) bad()
  if (v.version !== BACKUP_VERSION) {
    throw new BackupError('新しい版のアプリで作ったバックアップです。アプリを新しくしてから読みこんでください')
  }
  if (typeof v.title !== 'string') bad()
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: typeof v.exportedAt === 'string' ? v.exportedAt : '',
    title: v.title.slice(0, MAX_TITLE_LENGTH),
    ...(typeof v.color === 'string' ? { color: v.color } : {}),
    root: parseTheme(v.root, 1, { n: 0 }),
  }
}

// ---------------------------------------------------------------------
// バックアップ → マンダラ（体験モードとログイン後の両方で使う）
// ---------------------------------------------------------------------

/** 書きこみ先。体験モードはこのブラウザの中、ログイン後は Supabase の係を呼ぶ */
export interface RestoreWriter {
  /** マスに書く。そのマスを中央にした子ユニットの id を返す（作れなかったら null） */
  setCell(unitId: string, position: CellPosition, text: string): Promise<string | null>
  /** 1枚目 baseUnitId の、page 枚目のユニット（8マスが埋まるとできる。なければ null） */
  pageUnit(baseUnitId: string, page: number): Promise<string | null>
}

/**
 * 枚の並びを、書きこめる形にそろえる。
 * 2枚目は1枚目の8マスが埋まったときにしかできないので、途中の枚に空きがあって、
 * うしろの枚に文字があるときは、前に詰める（ふだんはそのまま）
 */
export function normalizePages(pages: (BackupCell | null)[][]): (BackupCell | null)[][] {
  const lastFilled = pages.reduce((last, page, i) => (page.some((c) => c !== null) ? i : last), 0)
  const used = pages.slice(0, lastFilled + 1)
  const gapBeforeLast = used.slice(0, -1).some((page) => page.some((c) => c === null))
  if (!gapBeforeLast) return used
  const items = used.flat().filter((c): c is BackupCell => c !== null)
  const out: (BackupCell | null)[][] = []
  for (let i = 0; i < items.length; i += 8) {
    const page: (BackupCell | null)[] = items.slice(i, i + 8)
    while (page.length < 8) page.push(null)
    out.push(page)
  }
  return out.length > 0 ? out : [Array<BackupCell | null>(8).fill(null)]
}

/** バックアップの中身を、書きこみ先に書く。onProgress には、書いたマスの数を渡す */
export async function writeBackup(
  backup: BackupFile,
  rootUnitId: string,
  writer: RestoreWriter,
  onProgress?: (done: number) => void,
): Promise<void> {
  let done = 0
  async function writeTheme(baseUnitId: string, theme: BackupTheme) {
    const pages = normalizePages(theme.pages)
    for (let i = 0; i < pages.length; i++) {
      const unitId = i === 0 ? baseUnitId : await writer.pageUnit(baseUnitId, i + 1)
      if (!unitId) return
      for (const position of POSITIONS) {
        const c = pages[i][position - 1]
        if (!c) continue
        const childId = await writer.setCell(unitId, position, c.text)
        done += 1
        onProgress?.(done)
        if (c.child && childId) await writeTheme(childId, c.child)
      }
    }
  }
  await writeTheme(rootUnitId, backup.root)
}

/** 体験モード：バックアップから、新しいマンダラを作る（このブラウザの中だけ） */
export async function restoreToState(backup: BackupFile, newId?: IdFactory): Promise<MandalaState> {
  let state = setTitle(createMandala('', newId), backup.title)
  if (backup.color) state = setMandalaColor(state, backup.color)
  const writer: RestoreWriter = {
    async setCell(unitId, position, text) {
      state = setCellText(state, unitId, position, text, newId)
      return getChildUnit(state, unitId, position)?.id ?? null
    },
    async pageUnit(baseUnitId, page) {
      const base = state.units[baseUnitId]
      return base ? getPages(state, base).find((u) => (u.page ?? 1) === page)?.id ?? null : null
    },
  }
  await writeBackup(backup, getRootUnit(state).id, writer)
  // 読みこみの書きこみは、操作の記録に残さない（取り消しの対象にもならない）
  return { ...state, operations: [] }
}

// ---------------------------------------------------------------------
// 文字だけ（字下げした文章）
// ---------------------------------------------------------------------

export type TextIndent = 'space' | 'tab'

/** 1行にする（マスの中の改行は空白に） */
function oneLine(text: string): string {
  return text.replace(/\s*\r?\n\s*/g, ' ').trim()
}

/**
 * ユニットから下を、字下げした文章にする。
 * - space：「・」と全角の空白で字下げ（ワープロやメモに貼る）
 * - tab：タブで字下げ（表計算に貼ると、段ごとに列が分かれる）
 * 1行目は、そのユニットの中央（最初のユニットなら題名）
 */
export function toIndentedText(state: MandalaState, from: Unit, indent: TextIndent = 'space'): string {
  const lines: string[] = [oneLine(getCenterText(state, from)) || '（テーマ未入力）']
  const seen = new Set<string>()
  const base = from.continuesUnitId ? state.units[from.continuesUnitId] ?? from : from
  function walk(theme: BackupTheme, level: number) {
    for (const page of theme.pages) {
      for (const c of page) {
        if (!c) continue
        const t = oneLine(c.text)
        lines.push(indent === 'tab' ? '\t'.repeat(level) + t : '　'.repeat(level - 1) + '・' + t)
        if (c.child) walk(c.child, level + 1)
      }
    }
  }
  walk(themeOf(state, base, seen), 1)
  return lines.join('\n')
}

/** 文章にしたときの行の数（題名の行をのぞく） */
export function countLines(text: string): number {
  return Math.max(0, text.split('\n').length - 1)
}
