import { useMemo, useState } from 'react'
import { backupFileName, countLines, toBackup, toIndentedText, type TextIndent } from '../lib/backup'
import { downloadFile } from '../lib/download'
import { getRootUnit, isRootUnit, type MandalaState, type Unit } from '../lib/mandala'

// 書き出し：「文字だけ」（字下げした文章をコピー）と「バックアップ」（ファイルに丸ごと保存）。
// どちらも、このブラウザの中で作るだけ。どこにも送らない。

interface Props {
  state: MandalaState
  /** いま開いているユニット（「今のユニットから下」に使う） */
  unit: Unit
}

export function ExportPanel({ state, unit }: Props) {
  const [scope, setScope] = useState<'all' | 'unit'>('all')
  const [indent, setIndent] = useState<TextIndent>('space')
  const [message, setMessage] = useState<string | null>(null)

  const atRoot = isRootUnit(unit)
  const from = scope === 'unit' && !atRoot ? unit : getRootUnit(state)
  const text = useMemo(() => toIndentedText(state, from, indent), [state, from, indent])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setMessage(`コピーしました（${countLines(text)}行）。ワープロや表計算に貼りつけられます`)
    } catch {
      setMessage('コピーできませんでした。下の文章を選んで、Ctrl + C でコピーしてください')
    }
  }

  function saveText() {
    downloadFile(backupFileName(state.mandala.title).replace(/\.mandala\.json$/, '.txt'), text, 'text/plain;charset=utf-8')
  }

  function saveBackup() {
    downloadFile(backupFileName(state.mandala.title), JSON.stringify(toBackup(state), null, 1), 'application/json')
    setMessage('バックアップを保存しました（「ダウンロード」フォルダ）')
  }

  return (
    <details className="settings-box export-box">
      <summary>書き出し・バックアップ</summary>

      <h3 className="export-title">文字だけ（字下げした文章）</h3>
      <div className="export-options">
        <div className="page-tabs" role="group" aria-label="どこから書き出すか">
          <button type="button" className={scope === 'all' || atRoot ? 'seg seg-on' : 'seg'} onClick={() => setScope('all')}>
            マンダラ全体
          </button>
          <button
            type="button"
            className={scope === 'unit' && !atRoot ? 'seg seg-on' : 'seg'}
            onClick={() => setScope('unit')}
            disabled={atRoot}
            title={atRoot ? '最初のユニットを開いているので、全体と同じです' : undefined}
          >
            今のユニットから下
          </button>
        </div>
        <div className="page-tabs" role="group" aria-label="字下げのしかた">
          <button type="button" className={indent === 'space' ? 'seg seg-on' : 'seg'} onClick={() => setIndent('space')}>
            ・と空白（文書に貼る）
          </button>
          <button type="button" className={indent === 'tab' ? 'seg seg-on' : 'seg'} onClick={() => setIndent('tab')}>
            タブ（表計算に貼る）
          </button>
        </div>
      </div>
      <textarea className="text-input export-preview" readOnly value={text} rows={8} aria-label="書き出す文章" />
      <div className="export-buttons">
        <button type="button" className="primary-button small-button" onClick={copy}>
          コピー
        </button>
        <button type="button" className="secondary-button small-button" onClick={saveText}>
          テキストファイルで保存
        </button>
      </div>

      <h3 className="export-title">バックアップ（ファイル）</h3>
      <p className="muted export-note">
        このマンダラを丸ごとファイルに保存します。あとで読みこむと、同じマンダラができます（別の端末へ移すときにも使えます）。
        ファイルに入るのは、マスの文字・題名・色だけです。だれが書いたかや名前は入りません。
        読みこむときは、体験モードでは画面のいちばん下、ログインして使うときはマンダラの一覧にある「バックアップから読みこむ」を押します。
      </p>
      <div className="export-buttons">
        <button type="button" className="secondary-button small-button" onClick={saveBackup}>
          バックアップを保存
        </button>
      </div>

      {message && (
        <p className="muted export-message" role="status">
          {message}
        </p>
      )}
    </details>
  )
}
