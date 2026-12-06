import { useEffect, useRef, useState } from 'react'

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, options: Record<string, unknown>) => string
      remove: (widgetId: string) => void
      reset: (widgetId: string) => void
    }
  }
}

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
let scriptPromise: Promise<void> | null = null

function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve()
  scriptPromise ??= new Promise((resolve, reject) => {
    // index.html starts the download when the website opens: wait for that copy.
    const early = document.getElementById('cf-turnstile-script') as HTMLScriptElement | null
    if (early && !early.dataset.failed) {
      early.addEventListener('load', () => resolve(), { once: true })
      early.addEventListener(
        'error',
        () => {
          early.dataset.failed = '1' // next attempt adds a fresh copy below
          scriptPromise = null
          reject(new Error('Turnstile failed to load'))
        },
        { once: true },
      )
      return
    }
    const s = document.createElement('script')
    s.src = SCRIPT_SRC
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      scriptPromise = null
      reject(new Error('Turnstile failed to load'))
    }
    document.head.appendChild(s)
  })
  return scriptPromise
}

/**
 * Cloudflare Turnstile "Verify you are human" widget.
 * Calls onToken with a token when verified, and with null when it expires or errors.
 * Change the `key` prop to get a fresh widget (tokens are single-use).
 * If the check fails (e.g. error 600010: blocked by an extension, VPN or privacy settings),
 * a message with a "Try again" button is shown instead of a silent dead widget.
 */
export default function Turnstile({
  onToken,
  action,
}: {
  onToken: (token: string | null) => void
  /** Which form this is (e.g. 'login'). The server only accepts a token made for that form. */
  action: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const widget = useRef<string | null>(null)
  const onTokenRef = useRef(onToken)
  onTokenRef.current = onToken
  const [problem, setProblem] = useState<string | null>(null)

  function retry() {
    setProblem(null)
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current)
  }

  useEffect(() => {
    let widgetId: string | null = null
    let cancelled = false

    loadScript()
      .then(() => {
        if (cancelled || !ref.current || !window.turnstile) return
        widgetId = window.turnstile.render(ref.current, {
          sitekey: import.meta.env.VITE_TURNSTILE_SITE_KEY,
          action,
          theme: 'dark',
          retry: 'auto', // Cloudflare retries a failed check by itself first
          callback: (token: string) => {
            setProblem(null)
            onTokenRef.current(token)
          },
          'expired-callback': () => onTokenRef.current(null),
          'error-callback': (code: string) => {
            onTokenRef.current(null)
            setProblem(
              `Human check failed (error ${code}). Try again, or turn off ad blockers / VPN, or open the page in a normal Chrome or Edge window.`,
            )
            return true // handled: don't throw in the console
          },
        })
        widget.current = widgetId
      })
      .catch(() => {
        onTokenRef.current(null)
        setProblem('Could not load the human check. Check your internet connection, then try again.')
      })

    return () => {
      cancelled = true
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId)
    }
  }, [action])

  return (
    <div className="turnstile-wrap">
      <div ref={ref} className="turnstile" />
      {problem && (
        <p className="turnstile-problem" role="alert">
          {problem}{' '}
          <button type="button" onClick={problem.startsWith('Could not load') ? () => window.location.reload() : retry}>
            Try again
          </button>
        </p>
      )}
    </div>
  )
}
