import { useState, type FormEvent } from 'react'
import { updateDisplayName } from '../lib/cloud'
import { ROOM_NAME_MAX, normalizeRoomName } from '../lib/room'
import { isDefaultSchoolName } from '../lib/schoolLogin'

interface Props {
  /** 学校のアカウントの先生 */
  teacher: boolean
  /** 表示名を決めたあと（ログインの状態を読み直す） */
  onDone: () => void
}

// 学校のアカウントで初めて入った人に、先に表示名を決めてもらう画面。
// 学校の GAS は本名もアドレスも渡さないので、仮の名前（学校の生徒 1a2b）のままだと、だれが書いたか分からない。
// 決めるまで、一覧やマンダラには進めない。決めたあとは、一覧の「あなたの表示名」で変えられる
export function SchoolNameSetup({ teacher, onDone }: Props) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const n = normalizeRoomName(value)
    if (!n) {
      setError(`表示名は1〜${ROOM_NAME_MAX}文字で入れてください`)
      return
    }
    if (isDefaultSchoolName(n)) {
      setError('ほかの名前にしてください')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await updateDisplayName(n)
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : '表示名を決められませんでした')
      setBusy(false)
    }
  }

  return (
    <main className="app-main login">
      <form className="login-box room-box name-setup" onSubmit={handleSubmit} aria-labelledby="name-setup-title">
        <h2 id="name-setup-title" className="login-box-title">
          はじめに、表示名を決めましょう
        </h2>
        <p className="muted room-note">
          {teacher
            ? '先生として入っています。表示名は、生徒やほかの先生の画面（入力中・ここに〇人）に出ます。'
            : '表示名は、いっしょに書く人の画面（入力中・ここに〇人）と、先生の一覧に出ます。'}
        </p>
        <div className="create-row">
          <input
            className="text-input"
            aria-label="表示名"
            placeholder={teacher ? '例：〇〇先生' : '例：3-2 12番'}
            value={value}
            maxLength={ROOM_NAME_MAX}
            autoComplete="off"
            autoFocus
            onChange={(e) => setValue(e.target.value)}
          />
          <button type="submit" className="primary-button" disabled={busy || value.trim() === ''}>
            {busy ? '保存しています…' : '決める'}
          </button>
        </div>
        {!teacher && <p className="muted room-note">あとから、一覧の「あなたの表示名」で変えられます。</p>}
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
      </form>
    </main>
  )
}
