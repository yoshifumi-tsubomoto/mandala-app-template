import { useRef } from 'react'
import { BackupError, MAX_BACKUP_BYTES, parseBackup, type BackupFile } from '../lib/backup'

// 「バックアップから読みこむ」ボタン。ファイルを選ぶと、形を確かめてから onLoad に渡す。
// ファイルはこのブラウザの中で読むだけ（読みこんだあと、どこに書くかは呼び出す側が決める）

interface Props {
  disabled?: boolean
  label?: string
  onLoad: (backup: BackupFile) => void
  onError: (message: string) => void
}

export function BackupImportButton({ disabled, label = 'バックアップから読みこむ', onLoad, onError }: Props) {
  const input = useRef<HTMLInputElement>(null)

  async function handleFile(file: File | undefined) {
    if (!file) return
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new BackupError('ファイルが大きすぎて読みこめません')
      onLoad(parseBackup(await file.text()))
    } catch (e) {
      onError(e instanceof BackupError ? e.message : 'ファイルを読みこめませんでした')
    } finally {
      if (input.current) input.current.value = ''
    }
  }

  return (
    <>
      <button type="button" className="text-button" disabled={disabled} onClick={() => input.current?.click()}>
        {label}
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />
    </>
  )
}
