import { useEffect, useState, type FormEvent } from 'react'
import './LogsPanel.css'
import './QuestionsPanel.css'

export interface Question {
  id: string
  kind: 'pick_business' | 'conflict'
  field?: string
  question: string
  options?: string[]
  none_label?: string
  allow_other?: boolean
}

/** One answer: an option index, "none of these" (NONE) or a typed value (OTHER). */
const NONE = -1
const OTHER = -2

/**
 * Pop-up where the owner answers the build's questions ("never invent facts: ask the user").
 * Submitting saves the answers and starts a rebuild that uses them.
 */
export default function QuestionsPanel({
  siteId,
  onClose,
  onSubmitted,
}: {
  siteId: number
  onClose: () => void
  onSubmitted: (siteId: number) => void
}) {
  const [questions, setQuestions] = useState<Question[] | null>(null)
  const [picked, setPicked] = useState<Record<string, number>>({})
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    fetch(`/api/sites/${siteId}`, { headers: { Accept: 'application/json' } })
      .then(async (res) => {
        if (!res.ok) throw new Error()
        const { site } = await res.json()
        const qs = ((site.questions ?? []) as Question[]).filter((q) => q.id)
        if (!qs.length) throw new Error('There are no questions waiting for this website.')
        setQuestions(qs)
      })
      .catch((e: Error) => setError(e.message || 'Could not load the questions. Please try again.'))
  }, [siteId])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !sending && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, sending])

  const unanswered = (questions ?? []).filter((q) => {
    const p = picked[q.id]
    return p === undefined || (p === OTHER && !typed[q.id]?.trim())
  })

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!questions || unanswered.length) return setError('Please answer every question.')

    const answers = Object.fromEntries(
      questions.map((q) => {
        const p = picked[q.id]
        return [q.id, p === OTHER ? { choice: null, other: typed[q.id].trim() } : { choice: p === NONE ? null : p, other: null }]
      }),
    )

    setSending(true)
    setError(null)
    try {
      const res = await fetch(`/api/sites/${siteId}/answers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ answers }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        const first = data?.errors ? Object.values(data.errors as Record<string, string[]>)[0]?.[0] : null
        throw new Error(first ?? data?.message ?? 'Could not save your answers. Please try again.')
      }
      onSubmitted(siteId)
    } catch (err) {
      setError((err as Error).message || 'Cannot reach the server. Please try again.')
      setSending(false)
    }
  }

  return (
    <div className="logs-backdrop" onClick={() => !sending && onClose()}>
      <form
        className="logs-panel qp-panel"
        role="dialog"
        aria-label="Answer questions"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <div className="logs-head">
          <h2>Help us get it right</h2>
          <button type="button" className="logs-close" onClick={onClose} aria-label="Close" disabled={sending}>
            ✕
          </button>
        </div>
        <p className="qp-sub">We never guess. Your answers are saved and used every time this website is built.</p>

        {!questions && !error && <p className="logs-note">Loading...</p>}

        {questions && (
          <ol className="qp-list">
            {questions.map((q) => (
              <li key={q.id} className="qp-q">
                <fieldset>
                  <legend>{q.question}</legend>
                  {(q.options ?? []).map((opt, i) => (
                    <label key={i} className={`qp-opt ${picked[q.id] === i ? 'on' : ''}`}>
                      <input type="radio" name={q.id} checked={picked[q.id] === i} onChange={() => setPicked({ ...picked, [q.id]: i })} />
                      <span>{opt}</span>
                    </label>
                  ))}
                  {q.kind === 'pick_business' && (
                    <label className={`qp-opt ${picked[q.id] === NONE ? 'on' : ''}`}>
                      <input type="radio" name={q.id} checked={picked[q.id] === NONE} onChange={() => setPicked({ ...picked, [q.id]: NONE })} />
                      <span>{q.none_label ?? 'None of these'}</span>
                    </label>
                  )}
                  {q.allow_other && (
                    <label className={`qp-opt ${picked[q.id] === OTHER ? 'on' : ''}`}>
                      <input type="radio" name={q.id} checked={picked[q.id] === OTHER} onChange={() => setPicked({ ...picked, [q.id]: OTHER })} />
                      <span>Something else:</span>
                      <input
                        className="qp-other"
                        value={typed[q.id] ?? ''}
                        placeholder={`Type the correct ${(q.field ?? 'value').replace(/_/g, ' ')}`}
                        maxLength={500}
                        onFocus={() => setPicked({ ...picked, [q.id]: OTHER })}
                        onChange={(e) => setTyped({ ...typed, [q.id]: e.target.value })}
                      />
                    </label>
                  )}
                </fieldset>
              </li>
            ))}
          </ol>
        )}

        {error && <p className="logs-note error">{error}</p>}

        {questions && (
          <div className="qp-actions">
            <span className="qp-count">
              {questions.length - unanswered.length} of {questions.length} answered
            </span>
            <button type="submit" className="qp-submit" disabled={sending || unanswered.length > 0}>
              {sending ? 'Saving...' : 'Save answers & rebuild'}
            </button>
          </div>
        )}
      </form>
    </div>
  )
}
