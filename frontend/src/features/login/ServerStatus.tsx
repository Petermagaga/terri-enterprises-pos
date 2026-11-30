import { useEffect, useState } from 'react'
import { CheckCircle2, RefreshCw, Server, Wifi, WifiOff } from 'lucide-react'

type ConnectionState = 'connecting' | 'online' | 'degraded' | 'unreachable'

function getHealthUrl() {
  const apiBase = import.meta.env.VITE_API_BASE_URL || '/api'
  const apiOrigin = /^https?:\/\//i.test(apiBase)
    ? new URL(apiBase).origin
    : window.location.origin

  return new URL('/health/', apiOrigin).toString()
}

export default function ServerStatus() {
  const [status, setStatus] = useState<ConnectionState>('connecting')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    const timeout = window.setTimeout(() => {
      controller.abort()
    }, 90_000)

    async function checkServer() {
      setStatus('connecting')

      try {
        const response = await fetch(getHealthUrl(), {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
          cache: 'no-store',
        })

        let health: { status?: string; database?: string } = {}

        try {
          health = await response.json()
        } catch {
          // A response without valid health JSON is not considered ready.
        }

        if (!active) return

        if (
          response.ok &&
          health.status === 'ok' &&
          health.database === 'ok'
        ) {
          setStatus('online')
        } else {
          setStatus('degraded')
        }
      } catch {
        if (active) setStatus('unreachable')
      } finally {
        window.clearTimeout(timeout)
      }
    }

    void checkServer()

    return () => {
      active = false
      controller.abort()
      window.clearTimeout(timeout)
    }
  }, [attempt])

  const statusContent = {
    connecting: {
      label: 'Waking up the system',
      detail: 'Connecting to the business platform in the background.',
      icon: RefreshCw,
    },
    online: {
      label: 'System is ready',
      detail: 'The server and database are responding normally.',
      icon: CheckCircle2,
    },
    degraded: {
      label: 'Server responding',
      detail: 'The server responded, but its health check is not fully clear.',
      icon: Server,
    },
    unreachable: {
      label: 'Connection not confirmed',
      detail: 'The server has not responded yet. You can still try signing in.',
      icon: WifiOff,
    },
  }[status]

  const StatusIcon = statusContent.icon

  return (
    <div className={`server-status server-status--${status}`} aria-live="polite">
      <span className="server-status__icon">
        <StatusIcon
          size={17}
          className={status === 'connecting' ? 'server-status__spin' : ''}
        />
      </span>

      <span className="server-status__copy">
        <strong>{statusContent.label}</strong>
        <small>{statusContent.detail}</small>
      </span>

      {(status === 'unreachable' || status === 'degraded') && (
        <button
          type="button"
          className="server-status__retry"
          onClick={() => setAttempt((value) => value + 1)}
          aria-label="Retry server connection"
          title="Retry connection"
        >
          <RefreshCw size={15} />
        </button>
      )}

      {status === 'online' && (
        <Wifi size={16} className="server-status__online-icon" />
      )}
    </div>
  )
}
