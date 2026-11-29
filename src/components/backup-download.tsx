import { useEffect, useRef, useState } from 'react'
import { Download, LoaderCircle } from 'lucide-react'

import { api } from '../lib/api'
import { errorMessage } from '../lib/format'

export function BackupDownload() {
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(() => () => request.current?.abort(), [])

  async function download() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setDownloading(true)
    setError(null)

    try {
      const backup = await api.getBackup(controller.signal)
      if (controller.signal.aborted) return
      const url = URL.createObjectURL(backup)
      const link = document.createElement('a')
      link.href = url
      link.download = 'public-snapshot.json.gz'
      try {
        document.body.append(link)
        link.click()
      } finally {
        link.remove()
        // Let the browser start the download before releasing its blob URL.
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(`Не удалось скачать бэкап: ${errorMessage(cause)}`)
      }
    } finally {
      request.current = null
      if (!controller.signal.aborted) setDownloading(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className="text-button backup-download"
        aria-label={
          downloading ? 'Скачивание бэкапа данных' : 'Скачать бэкап данных'
        }
        title="Скачать бэкап данных"
        aria-busy={downloading}
        disabled={downloading}
        onClick={() => void download()}
      >
        {downloading ? (
          <LoaderCircle size={15} className="spin" aria-hidden="true" />
        ) : (
          <Download size={15} aria-hidden="true" />
        )}
        {downloading ? 'Скачивание…' : 'Скачать бэкап'}
      </button>
      {error && (
        <span className="backup-error" role="alert">
          {error}
        </span>
      )}
    </>
  )
}
