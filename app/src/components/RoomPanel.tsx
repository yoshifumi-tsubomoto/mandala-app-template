import { useCallback, useEffect, useState } from 'react'
import {
  closeRoom,
  getLatestRoom,
  listRoomMembers,
  openRoom,
  removeRoomMember,
  type OpenRoom,
  type RoomMember,
} from '../lib/cloud'
import { formatRoomCode } from '../lib/room'

interface Props {
  mandalaId: string
}

function formatTime(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

/** 入った人の一覧を読み直す間隔（パネルを開いているあいだだけ） */
const RELOAD_MS = 10000

// 生徒の部屋（管理者だけ）：合言葉を開く・閉じる・大きく見せる、入った生徒の一覧と「外す」
export function RoomPanel({ mandalaId }: Props) {
  const [room, setRoom] = useState<OpenRoom | null | undefined>(undefined)
  // いちばん新しい合言葉が、もう使えなくなったとき（いつまでだったかを出す）
  const [ended, setEnded] = useState<{ expiresAt: string } | null>(null)
  const [members, setMembers] = useState<RoomMember[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [big, setBig] = useState(false)

  const reload = useCallback(async () => {
    try {
      const [r, m] = await Promise.all([getLatestRoom(mandalaId), listRoomMembers(mandalaId)])
      setRoom(r && r.open ? r : null)
      setEnded(r && !r.open ? { expiresAt: r.expiresAt } : null)
      setMembers(m)
    } catch (e) {
      setError(e instanceof Error ? e.message : '部屋を読み込めませんでした')
    }
  }, [mandalaId])

  useEffect(() => {
    let alive = true
    const load = () => {
      Promise.all([getLatestRoom(mandalaId), listRoomMembers(mandalaId)])
        .then(([r, m]) => {
          if (!alive) return
          setRoom(r && r.open ? r : null)
          setEnded(r && !r.open ? { expiresAt: r.expiresAt } : null)
          setMembers(m)
        })
        .catch((e: unknown) => {
          if (alive) setError(e instanceof Error ? e.message : '部屋を読み込めませんでした')
        })
    }
    load()
    const timer = setInterval(load, RELOAD_MS)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [mandalaId])

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      await reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'うまくいきませんでした')
    } finally {
      setBusy(false)
    }
  }

  function handleRemove(m: RoomMember) {
    if (!window.confirm(`「${m.name}」をこのマンダラから外しますか？\n外した人は、このマンダラの部屋にもう入れません。書いた内容は残ります。`)) return
    void run(() => removeRoomMember(mandalaId, m.userId))
  }

  const roomUrl = room ? `${window.location.origin}/?room=${room.code}` : ''

  return (
    <section className="room-panel" aria-label="合言葉で生徒を入れる">
      <strong>合言葉で生徒を入れる</strong>
      <p className="muted">
        合言葉を出して生徒に見せると、生徒はその合言葉を入れて、このマンダラに入れます（ログインの画面、または一覧の「先生が開いた部屋に入る」）。合言葉は、出してから24時間使えます。一度入った生徒は、そのあと合言葉なしで開けます。
      </p>

      {room === undefined && <p className="muted">読み込んでいます…</p>}

      {room === null && (
        <>
          {ended && <p className="muted">前の合言葉は {formatTime(ended.expiresAt)} に使えなくなりました。もう一度出すと、新しい合言葉になります。</p>}
          <div className="share-buttons">
            <button type="button" className="primary-button" disabled={busy} onClick={() => run(() => openRoom(mandalaId, 'editor'))}>
              合言葉を出す（生徒も書ける）
            </button>
            <button type="button" className="secondary-button" disabled={busy} onClick={() => run(() => openRoom(mandalaId, 'viewer'))}>
              合言葉を出す（生徒は見るだけ）
            </button>
          </div>
        </>
      )}

      {room && (
        <div className="room-open">
          <p className="room-code" aria-label="部屋の合言葉">
            {formatRoomCode(room.code)}
          </p>
          <p className="muted">
            合言葉（{room.role === 'editor' ? '生徒も書ける' : '生徒は見るだけ'}）・{formatTime(room.expiresAt)} まで使えます
          </p>
          <div className="share-buttons">
            <button type="button" className="primary-button" onClick={() => setBig(true)}>
              大きく見せる
            </button>
            <button type="button" className="secondary-button" disabled={busy} onClick={() => run(() => openRoom(mandalaId, room.role))}>
              合言葉を変える
            </button>
            <button type="button" className="secondary-button" disabled={busy} onClick={() => run(() => closeRoom(mandalaId))}>
              合言葉を止める
            </button>
          </div>
        </div>
      )}

      <div className="room-members">
        <strong>合言葉で入った人（{members.length}人）</strong>
        {members.length === 0 ? (
          <p className="muted">まだいません。</p>
        ) : (
          <ul className="room-member-list">
            {members.map((m) => (
              <li key={m.userId}>
                <span>
                  {m.name}
                  <span className="muted">（{m.role === 'viewer' ? '見るだけ' : '書ける'}）</span>
                </span>
                <button type="button" className="text-button" disabled={busy} onClick={() => handleRemove(m)}>
                  外す
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}

      {big && room && (
        <div className="room-big" role="dialog" aria-modal="true" aria-label="部屋の合言葉を大きく表示">
          <p className="room-big-lead">ログインの画面で「部屋の合言葉」に入れてください</p>
          <p className="room-big-code">{formatRoomCode(room.code)}</p>
          <p className="room-big-url">{roomUrl}</p>
          <button type="button" className="primary-button" autoFocus onClick={() => setBig(false)}>
            閉じる
          </button>
        </div>
      )}
    </section>
  )
}
