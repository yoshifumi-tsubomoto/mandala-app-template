import { describe, expect, it } from 'vitest'
import {
  BackupError,
  backupFileName,
  countBackupCells,
  normalizePages,
  parseBackup,
  restoreToState,
  toBackup,
  toIndentedText,
  type BackupCell,
} from './backup'
import { POSITIONS } from './grid'
import {
  createMandala,
  getCell,
  getChildUnit,
  getPages,
  getRootUnit,
  setCellText,
  setMandalaColor,
  setTitle,
  type IdFactory,
  type MandalaState,
} from './mandala'

function counterIds(prefix = 'id'): IdFactory {
  let n = 0
  return () => `${prefix}-${++n}`
}

// ダミーのマンダラ：題名「ダミーの題」、セル1「ダミーA」の先にセル1「ダミーA1」、セル3「ダミーC」
function sample(): MandalaState {
  const ids = counterIds()
  let s = setTitle(createMandala('', ids), 'ダミーの題')
  const root = getRootUnit(s)
  s = setCellText(s, root.id, 1, 'ダミーA', ids)
  s = setCellText(s, root.id, 3, 'ダミーC\n2行目', ids)
  const a = getChildUnit(s, root.id, 1)!
  s = setCellText(s, a.id, 1, 'ダミーA1', ids)
  return setMandalaColor(s, 'blue')
}

describe('文字だけ', () => {
  it('「・」と全角の空白で字下げする（マスの中の改行は空白に）', () => {
    const s = sample()
    expect(toIndentedText(s, getRootUnit(s))).toBe('ダミーの題\n・ダミーA\n　・ダミーA1\n・ダミーC 2行目')
  })

  it('タブで字下げする', () => {
    const s = sample()
    expect(toIndentedText(s, getRootUnit(s), 'tab')).toBe('ダミーの題\n\tダミーA\n\t\tダミーA1\n\tダミーC 2行目')
  })

  it('今のユニットから下だけにできる', () => {
    const s = sample()
    const a = getChildUnit(s, getRootUnit(s).id, 1)!
    expect(toIndentedText(s, a)).toBe('ダミーA\n・ダミーA1')
  })

  it('文字を消したマスの先（隠れているユニット）は入れない', () => {
    let s = sample()
    s = setCellText(s, getRootUnit(s).id, 1, '')
    expect(toIndentedText(s, getRootUnit(s))).toBe('ダミーの題\n・ダミーC 2行目')
  })

  it('2枚目も続けて入れる', () => {
    const ids = counterIds()
    let s = setTitle(createMandala('', ids), 'ダミー')
    const root = getRootUnit(s)
    for (const p of POSITIONS) s = setCellText(s, root.id, p, `ダミー${p}`, ids)
    const second = getPages(s, root)[1]
    s = setCellText(s, second.id, 1, 'ダミー9', ids)
    const lines = toIndentedText(s, getRootUnit(s)).split('\n')
    expect(lines).toHaveLength(10)
    expect(lines[9]).toBe('・ダミー9')
  })
})

describe('バックアップ', () => {
  it('文字・題名・色だけを入れ、id や操作の記録は入れない', () => {
    const b = toBackup(sample(), new Date('2026-12-05T00:00:00Z'))
    expect(b.title).toBe('ダミーの題')
    expect(b.color).toBe('blue')
    expect(countBackupCells(b.root)).toBe(3)
    const json = JSON.stringify(b)
    expect(json).not.toContain('id-')
    expect(json).not.toContain('operations')
  })

  it('書き出して読みこむと、同じ文章になる', async () => {
    const s = sample()
    const back = await restoreToState(parseBackup(JSON.stringify(toBackup(s))), counterIds('new'))
    expect(back.mandala.title).toBe('ダミーの題')
    expect(back.mandala.color).toBe('blue')
    expect(back.operations).toEqual([])
    expect(toIndentedText(back, getRootUnit(back))).toBe(toIndentedText(s, getRootUnit(s)))
    // マスの位置もそのまま
    expect(getCell(back, getRootUnit(back).id, 3)?.text).toBe('ダミーC\n2行目')
  })

  it('2枚目のあるマンダラも、そのまま戻る', async () => {
    const ids = counterIds()
    let s = setTitle(createMandala('', ids), 'ダミー')
    const root = getRootUnit(s)
    for (const p of POSITIONS) s = setCellText(s, root.id, p, `ダミー${p}`, ids)
    s = setCellText(s, getPages(s, root)[1].id, 2, 'ダミー10', ids)
    const back = await restoreToState(parseBackup(JSON.stringify(toBackup(s))), counterIds('new'))
    const pages = getPages(back, getRootUnit(back))
    expect(getCell(back, pages[1].id, 2)?.text).toBe('ダミー10')
  })

  it('途中の枚に空きがあって、うしろの枚に文字があるときは前に詰める', () => {
    const c = (t: string): BackupCell => ({ text: t })
    const page1 = [c('1'), null, c('3'), c('4'), c('5'), c('6'), c('7'), c('8')]
    const page2 = [c('9'), null, null, null, null, null, null, null]
    const out = normalizePages([page1, page2])
    expect(out).toHaveLength(1)
    expect(out[0].map((x) => x?.text ?? null)).toEqual(['1', '3', '4', '5', '6', '7', '8', '9'])
    // ふつうのとき（前の枚が埋まっている）はそのまま。うしろの空の枚は省く
    const full = POSITIONS.map((p) => c(String(p)))
    const empty = Array<BackupCell | null>(8).fill(null)
    expect(normalizePages([full, page2, empty])).toEqual([full, page2])
  })

  it('ちがうファイルは読みこまない', () => {
    expect(() => parseBackup('こわれた')).toThrow(BackupError)
    expect(() => parseBackup('{"format":"other"}')).toThrow(BackupError)
    expect(() => parseBackup(JSON.stringify({ ...toBackup(sample()), version: 2 }))).toThrow(/新しい版/)
    const broken = { ...toBackup(sample()), root: { pages: [[{ text: 1 }]] } }
    expect(() => parseBackup(JSON.stringify(broken))).toThrow(BackupError)
  })

  it('ファイル名は「題名_日付.mandala.json」。使えない文字は除く', () => {
    expect(backupFileName('ダミー/題:名', new Date(2026, 11, 5))).toBe('ダミー題名_20261205.mandala.json')
    expect(backupFileName('  ', new Date(2026, 0, 2))).toBe('マンダラ_20260102.mandala.json')
  })
})
