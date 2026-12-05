// ファイルをこのブラウザから保存する（どこにも送らない）

/** ファイルとして保存する（Chromebook では「ダウンロード」フォルダに入る） */
export function downloadFile(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
