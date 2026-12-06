import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import LogsPanel from './LogsPanel'
import QuestionsPanel from './QuestionsPanel'
import './Assistant.css'

/* ------------------------------------------------------------------ types */

type Mode = 'text' | 'voice'
type VoiceState = 'idle' | 'recording' | 'transcribing' | 'thinking' | 'speaking'

interface Action {
  type: 'navigate' | 'fill_build_form' | 'start_build' | 'open_questions' | 'show_logs'
  to?: 'dashboard' | 'build' | 'settings' | 'help' | 'site' | 'live'
  site_id?: number | null
  slug?: string | null
  business_name?: string
  city?: string
  google_url?: string
  social_links?: string[]
  ai_model?: string
}

interface Msg {
  id: number
  role: 'user' | 'assistant'
  text: string
  action?: Action | null
  suggestions?: string[]
  done?: boolean // action already carried out
  pdf?: string // name of the PDF sent with this message
}

interface VoiceOptions {
  tts_models: { id: string; label: string }[]
  voices: { id: string; label: string }[]
  default_tts: string
  default_voice: string
}

interface VoicePrefs {
  model: string // a Gemini TTS model id, or BROWSER
  voice: string
  readAloud: boolean // text mode: speak replies too
}

/* ------------------------------------------------------------------ constants */

const BROWSER = 'browser' // the browser's built-in voice: free, offline, instant
const HISTORY_KEY = 'instaweb.assistant.history'
const PREFS_KEY = 'instaweb.assistant.voice'
const MAX_RECORD_MS = 30000
const MAX_PDF_MB = 10 // same limit as the build form
const PDF_ONLY_TEXT = 'Please read this PDF and tell me what it contains.'
const HIDDEN_ON = [/^\/$/, /^\/login/, /^\/signup/, /^\/s\//] // public pages: no assistant

const STARTERS = ['Help me build a website', 'What is the status of my websites?', 'How do I publish my website?']

let nextId = Date.now()

function loadHistory(): Msg[] {
  try {
    return JSON.parse(sessionStorage.getItem(HISTORY_KEY) ?? '[]')
  } catch {
    return []
  }
}

function loadVoicePrefs(): VoicePrefs | null {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null')
  } catch {
    return null
  }
}

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function actionLabel(a: Action): string {
  switch (a.type) {
    case 'navigate':
      return (
        { dashboard: 'Open dashboard', build: 'Open build form', settings: 'Open Settings', help: 'Open Help & support', site: 'Open website', live: 'View live website' }[
          a.to ?? 'dashboard'
        ] ?? 'Open'
      )
    case 'fill_build_form':
      return 'Fill the build form'
    case 'start_build':
      return `Start building${a.business_name ? ` "${a.business_name}"` : ''}`
    case 'open_questions':
      return 'Answer the questions'
    case 'show_logs':
      return 'See the logs'
  }
}

/* ------------------------------------------------------------------ component */

/** The AI assistant: a small button on every logged-in page that opens a text + voice chat. */
export default function Assistant() {
  const location = useLocation()
  const navigate = useNavigate()
  const hidden = HIDDEN_ON.some((re) => re.test(location.pathname))

  const [userName, setUserName] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<Mode>('text')
  const [messages, setMessages] = useState<Msg[]>(loadHistory)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [voiceState, setVoiceState] = useState<VoiceState>('idle')
  const [recordMs, setRecordMs] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [options, setOptions] = useState<VoiceOptions | null>(null)
  const [vprefs, setVprefs] = useState<VoicePrefs>(() => loadVoicePrefs() ?? { model: '', voice: '', readAloud: false })
  const [questionsFor, setQuestionsFor] = useState<number | null>(null)
  const [logsFor, setLogsFor] = useState<number | null>(null)
  // A PDF the user attached. It stays attached (and is sent with every message) until removed,
  // so follow-up questions about it work, and it is added to a build started from the chat.
  const [pdf, setPdf] = useState<File | null>(null)
  const pdfInput = useRef<HTMLInputElement>(null)

  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const recordTimer = useRef<number | undefined>(undefined)
  const audio = useRef<HTMLAudioElement | null>(null)
  const modeRef = useRef(mode)
  modeRef.current = mode

  /* ---------- who is logged in (the button only shows for logged-in users) ---------- */
  useEffect(() => {
    if (hidden) {
      // Logged out / public page: forget the chat so the next user starts fresh.
      if (/^\/(login|signup)?$/.test(location.pathname)) {
        setUserName(null)
        setMessages([])
        sessionStorage.removeItem(HISTORY_KEY)
      }
      setOpen(false)
      return
    }
    if (userName) return
    fetch('/api/me', { headers: { Accept: 'application/json' } })
      .then(async (res) => (res.ok ? setUserName((await res.json()).user?.name ?? '') : setUserName(null)))
      .catch(() => setUserName(null))
  }, [hidden, location.pathname, userName])

  useEffect(() => {
    sessionStorage.setItem(HISTORY_KEY, JSON.stringify(messages.slice(-40)))
  }, [messages])

  useEffect(() => {
    if (options) localStorage.setItem(PREFS_KEY, JSON.stringify(vprefs))
  }, [vprefs, options])

  // Voice options load the first time the chat opens.
  useEffect(() => {
    if (!open || options) return
    fetch('/api/assistant/voices', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((o: VoiceOptions) => {
        setOptions(o)
        setVprefs((p) => ({
          ...p,
          model: p.model === BROWSER || o.tts_models.some((m) => m.id === p.model) ? p.model : o.default_tts,
          voice: o.voices.some((v) => v.id === p.voice) ? p.voice : o.default_voice,
        }))
      })
      .catch(() => setVprefs((p) => ({ ...p, model: BROWSER })))
  }, [open, options])

  // Keep the newest message in view.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, busy, voiceState])

  useEffect(() => {
    if (open && mode === 'text') inputRef.current?.focus()
  }, [open, mode])

  // Esc closes; leaving the page stops sound and the microphone.
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !questionsFor && !logsFor && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, questionsFor, logsFor])

  const stopSpeaking = useCallback(() => {
    audio.current?.pause()
    audio.current = null
    window.speechSynthesis?.cancel()
    setVoiceState((s) => (s === 'speaking' ? 'idle' : s))
  }, [])

  useEffect(() => {
    if (!open) {
      stopSpeaking()
      if (recorder.current?.state === 'recording') recorder.current.stop()
    }
  }, [open, stopSpeaking])

  /* ---------- speaking ---------- */
  function speakWithBrowser(text: string) {
    if (!('speechSynthesis' in window)) return setVoiceState('idle')
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.onend = () => setVoiceState('idle')
    u.onerror = () => setVoiceState('idle')
    setVoiceState('speaking')
    window.speechSynthesis.speak(u)
  }

  async function speak(text: string) {
    stopSpeaking()
    if (!text.trim()) return
    if (vprefs.model === BROWSER || !vprefs.model) return speakWithBrowser(text)
    setVoiceState('speaking')
    try {
      const res = await fetch('/api/assistant/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'audio/wav, application/json' },
        body: JSON.stringify({ text: text.slice(0, 1500), model: vprefs.model, voice: vprefs.voice }),
      })
      if (!res.ok) throw new Error()
      const url = URL.createObjectURL(await res.blob())
      const a = new Audio(url)
      audio.current = a
      a.onended = () => {
        URL.revokeObjectURL(url)
        if (audio.current === a) setVoiceState('idle')
      }
      await a.play()
    } catch {
      // The voice model is busy or out of quota: the browser's voice keeps the conversation going.
      setNotice('The AI voice is unavailable right now, so your browser voice is reading instead.')
      speakWithBrowser(text)
    }
  }

  /* ---------- actions the assistant suggests ---------- */
  async function runAction(msg: Msg) {
    const a = msg.action
    if (!a) return
    const markDone = () => setMessages((ms) => ms.map((m) => (m.id === msg.id ? { ...m, done: true } : m)))

    if (a.type === 'navigate') {
      const to =
        a.to === 'site' ? `/sites/${a.site_id}` : a.to === 'live' ? `/s/${a.slug}` : { dashboard: '/home', build: '/build', settings: '/settings', help: '/help' }[a.to ?? 'dashboard']
      if (a.to === 'live') window.open(to, '_blank', 'noopener')
      else navigate(to ?? '/home')
      markDone()
    } else if (a.type === 'fill_build_form') {
      navigate('/build', {
        state: {
          prefill: { business_name: a.business_name, city: a.city, google_url: a.google_url, social_links: a.social_links, ai_model: a.ai_model, files: pdf ? [pdf] : [] },
        },
      })
      markDone()
    } else if (a.type === 'open_questions' && a.site_id) {
      setQuestionsFor(a.site_id)
    } else if (a.type === 'show_logs' && a.site_id) {
      setLogsFor(a.site_id)
    } else if (a.type === 'start_build') {
      setBusy(true)
      try {
        const body = new FormData()
        body.append('business_name', a.business_name ?? '')
        body.append('city', a.city ?? '')
        body.append('google_url', a.google_url ?? '')
        ;(a.social_links ?? []).forEach((l) => body.append('social_links[]', l))
        if (a.ai_model) body.append('ai_model', a.ai_model)
        if (pdf) body.append('files[]', pdf)
        const res = await fetch('/api/sites', { method: 'POST', headers: { Accept: 'application/json' }, body })
        const data = await res.json().catch(() => null)
        if (!res.ok) {
          const first = data?.errors ? Object.values(data.errors as Record<string, string[]>)[0]?.[0] : null
          throw new Error(first ?? data?.message ?? 'Could not start the build.')
        }
        markDone()
        add({ role: 'assistant', text: `Your build has started. I'm opening the progress screen for you.` })
        navigate(`/build/${data.site.id}`)
      } catch (e) {
        add({ role: 'assistant', text: `I couldn't start the build: ${(e as Error).message} You can use the build form instead.` })
      } finally {
        setBusy(false)
      }
    }
  }

  /* ---------- chatting ---------- */
  function add(m: Omit<Msg, 'id'>): Msg {
    const msg = { ...m, id: ++nextId }
    setMessages((ms) => [...ms, msg])
    return msg
  }

  async function ask(text: string) {
    const clean = text.trim() || (pdf ? PDF_ONLY_TEXT : '')
    if (!clean || busy) return
    setNotice(null)
    stopSpeaking()
    // Show the PDF on the first message it is sent with.
    const pdfIsNew = !!pdf && !messages.some((m) => m.role === 'user' && m.pdf === pdf.name)
    const history = [...messages, { id: ++nextId, role: 'user' as const, text: clean, pdf: pdfIsNew ? pdf.name : undefined }]
    setMessages(history)
    setInput('')
    setBusy(true)
    if (modeRef.current === 'voice') setVoiceState('thinking')

    try {
      const turns = history.slice(-16).map(({ role, text }) => ({ role, text }))
      let res: Response
      if (pdf) {
        // With a PDF: send as a form upload.
        const body = new FormData()
        turns.forEach((t, i) => {
          body.append(`messages[${i}][role]`, t.role)
          body.append(`messages[${i}][text]`, t.text)
        })
        body.append('page', location.pathname)
        body.append('voice', modeRef.current === 'voice' ? '1' : '0')
        body.append('pdf', pdf)
        res = await fetch('/api/assistant/chat', { method: 'POST', headers: { Accept: 'application/json' }, body })
      } else {
        res = await fetch('/api/assistant/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ messages: turns, page: location.pathname, voice: modeRef.current === 'voice' }),
        })
      }
      if (res.status === 401) {
        setUserName(null)
        throw new Error('You were logged out. Please log in again.')
      }
      const data = await res.json().catch(() => null)
      if (res.status === 413) throw new Error(`That PDF is too large. Please use one under ${MAX_PDF_MB} MB.`)
      if (!res.ok || !data) {
        const first = data?.errors ? Object.values(data.errors as Record<string, string[]>)[0]?.[0] : null
        throw new Error(first ?? data?.message ?? 'The assistant could not answer. Please try again.')
      }

      const msg = add({ role: 'assistant', text: data.reply, action: data.action, suggestions: data.suggestions })
      const speakIt = modeRef.current === 'voice' || vprefs.readAloud
      if (speakIt) await speak(data.reply)
      else setVoiceState('idle')
      // In voice mode, simple navigation happens straight away (building always needs a tap).
      if (modeRef.current === 'voice' && msg.action && msg.action.type !== 'start_build') runAction(msg)
    } catch (e) {
      add({ role: 'assistant', text: (e as Error).message })
      setVoiceState('idle')
    } finally {
      setBusy(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    ask(input)
  }

  /* ---------- PDF attachment ---------- */
  function pickPdf(file: File | undefined) {
    if (pdfInput.current) pdfInput.current.value = '' // so the same file can be picked again
    if (!file) return
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
    if (!isPdf) return setNotice('Please choose a PDF file.')
    if (file.size > MAX_PDF_MB * 1024 * 1024) return setNotice(`That PDF is ${formatSize(file.size)}. Please use one under ${MAX_PDF_MB} MB.`)
    setNotice(null)
    setPdf(file)
    if (modeRef.current === 'text') inputRef.current?.focus()
  }

  const attachButton = (
    <button
      type="button"
      className={`as-attach ${pdf ? 'on' : ''}`}
      onClick={() => pdfInput.current?.click()}
      disabled={busy || voiceState === 'recording'}
      aria-label={pdf ? 'Replace the attached PDF' : 'Attach a PDF'}
      title={pdf ? 'Replace the PDF' : 'Attach a PDF'}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21.4 11.1 12.2 20.3a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5" />
      </svg>
    </button>
  )

  /* ---------- voice input ---------- */
  async function startRecording() {
    setNotice(null)
    stopSpeaking()
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setNotice('Voice input is not supported in this browser. Please use Chrome or Edge, or type instead.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t))
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined)
      chunks.current = []
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data)
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        window.clearInterval(recordTimer.current)
        sendRecording(new Blob(chunks.current, { type: rec.mimeType || 'audio/webm' }))
      }
      recorder.current = rec
      rec.start()
      setRecordMs(0)
      setVoiceState('recording')
      const started = Date.now()
      recordTimer.current = window.setInterval(() => {
        const ms = Date.now() - started
        setRecordMs(ms)
        if (ms >= MAX_RECORD_MS && rec.state === 'recording') rec.stop()
      }, 200)
    } catch {
      setNotice('Microphone access was blocked. Allow the microphone in your browser (the icon in the address bar), or type instead.')
      setVoiceState('idle')
    }
  }

  function stopRecording() {
    if (recorder.current?.state === 'recording') recorder.current.stop()
  }

  async function sendRecording(blob: Blob) {
    if (blob.size < 2000) {
      setVoiceState('idle')
      setNotice("I didn't hear anything. Tap the microphone and speak, then tap again to send.")
      return
    }
    setVoiceState('transcribing')
    try {
      const ext = blob.type.includes('ogg') ? 'ogg' : blob.type.includes('mp4') ? 'm4a' : 'webm'
      const body = new FormData()
      body.append('audio', blob, `voice.${ext}`)
      const res = await fetch('/api/assistant/transcribe', { method: 'POST', headers: { Accept: 'application/json' }, body })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.message ?? 'Could not understand the recording.')
      if (!data.text?.trim()) {
        setVoiceState('idle')
        setNotice("I couldn't make out any words. Please try again a little closer to the microphone.")
        return
      }
      await ask(data.text)
    } catch (e) {
      setVoiceState('idle')
      setNotice((e as Error).message)
    }
  }

  /* ---------- render ---------- */
  if (hidden || userName === null) return null // public page, or not logged in

  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant')
  const suggestions = messages.length === 0 ? STARTERS : busy ? [] : lastAssistant?.suggestions ?? []
  const voiceBusy = voiceState === 'transcribing' || voiceState === 'thinking'

  return (
    <>
      {!open && (
        <button type="button" className="as-fab" onClick={() => setOpen(true)} aria-label="Open the AI assistant">
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 2l1.8 5.4L19 9l-5.2 1.6L12 16l-1.8-5.4L5 9l5.2-1.6Z" />
            <path d="M19 14l.9 2.6L22 17.5l-2.1.9L19 21l-.9-2.6-2.1-.9 2.1-.9Z" opacity=".75" />
          </svg>
          <span className="as-fab-label">Ask AI</span>
        </button>
      )}

      {open && (
        <section className="as-panel" role="dialog" aria-label="AI assistant">
          {/* Header */}
          <header className="as-head">
            <div className="as-title">
              <span className={`as-orb ${busy || voiceState !== 'idle' ? 'live' : ''}`} aria-hidden="true" />
              <div>
                <strong>AI Assistant</strong>
                <small>{busy ? 'Thinking...' : voiceState === 'speaking' ? 'Speaking...' : 'Ask me anything about your websites'}</small>
              </div>
            </div>
            <div className="as-head-btns">
              <button type="button" className={`as-icon ${showSettings ? 'on' : ''}`} onClick={() => setShowSettings((s) => !s)} aria-label="Voice settings" title="Voice settings">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
                  <circle cx="16" cy="6" r="2" />
                  <circle cx="10" cy="12" r="2" />
                  <circle cx="18" cy="18" r="2" />
                </svg>
              </button>
              {messages.length > 0 && (
                <button
                  type="button"
                  className="as-icon"
                  onClick={() => {
                    stopSpeaking()
                    setMessages([])
                    setNotice(null)
                    setPdf(null)
                  }}
                  aria-label="New chat"
                  title="New chat"
                >
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                </button>
              )}
              <button type="button" className="as-icon" onClick={() => setOpen(false)} aria-label="Close the assistant" title="Close">
                ✕
              </button>
            </div>
          </header>

          {/* Mode switch */}
          <div className="as-modes" role="tablist" aria-label="Chat mode">
            {(['text', 'voice'] as Mode[]).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                className={mode === m ? 'on' : ''}
                onClick={() => {
                  stopSpeaking()
                  if (recorder.current?.state === 'recording') recorder.current.stop()
                  setMode(m)
                }}
              >
                {m === 'text' ? '⌨ Text' : '🎙 Voice'}
              </button>
            ))}
          </div>

          {/* Voice settings */}
          {showSettings && (
            <div className="as-settings">
              <label>
                <span>Voice model</span>
                <select value={vprefs.model} onChange={(e) => setVprefs({ ...vprefs, model: e.target.value })}>
                  {(options?.tts_models ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                  <option value={BROWSER}>Browser voice (free, offline, instant)</option>
                </select>
              </label>
              {vprefs.model !== BROWSER && (
                <label>
                  <span>Voice</span>
                  <select value={vprefs.voice} onChange={(e) => setVprefs({ ...vprefs, voice: e.target.value })}>
                    {(options?.voices ?? []).map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="as-check">
                <input type="checkbox" checked={vprefs.readAloud} onChange={(e) => setVprefs({ ...vprefs, readAloud: e.target.checked })} />
                <span>Read replies aloud in text mode too</span>
              </label>
              <button type="button" className="as-test" onClick={() => speak('Hi! This is how I sound. How can I help with your website today?')}>
                ▶ Test this voice
              </button>
            </div>
          )}

          {/* Messages */}
          <div className="as-list" ref={listRef} aria-live="polite">
            {messages.length === 0 && (
              <div className="as-msg assistant">
                <p>
                  Hi{userName ? ` ${userName.split(' ')[0]}` : ''}! 👋 I can answer questions, check on your websites, explain what a build needs from you, or build a
                  new website with you step by step. Type or switch to Voice and just talk.
                </p>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`as-msg ${m.role}`}>
                {m.pdf && (
                  <span className="as-msg-file" title={m.pdf}>
                    📄 {m.pdf}
                  </span>
                )}
                <p>{m.text}</p>
                {m.role === 'assistant' && (
                  <div className="as-msg-tools">
                    {m.action && (
                      <button type="button" className={`as-action ${m.action.type === 'start_build' ? 'go' : ''}`} onClick={() => runAction(m)} disabled={busy || (m.done && m.action.type === 'start_build')}>
                        {m.done && m.action.type === 'start_build' ? '✓ Build started' : actionLabel(m.action)}
                        {!(m.done && m.action.type === 'start_build') && ' →'}
                      </button>
                    )}
                    <button type="button" className="as-listen" onClick={() => speak(m.text)} aria-label="Listen to this reply" title="Listen">
                      🔊
                    </button>
                  </div>
                )}
              </div>
            ))}
            {busy && mode === 'text' && (
              <div className="as-msg assistant">
                <p className="as-typing" aria-label="The assistant is typing">
                  <span />
                  <span />
                  <span />
                </p>
              </div>
            )}
          </div>

          {notice && (
            <p className="as-notice" role="status">
              {notice}
              <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss">
                ✕
              </button>
            </p>
          )}

          {suggestions.length > 0 && voiceState === 'idle' && (
            <div className="as-chips">
              {suggestions.map((s) => (
                <button key={s} type="button" onClick={() => ask(s)} disabled={busy}>
                  {s}
                </button>
              ))}
            </div>
          )}

          {/* Attached PDF (text and voice) */}
          <input ref={pdfInput} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => pickPdf(e.target.files?.[0])} />
          {pdf && (
            <div className="as-file">
              <span className="as-file-icon" aria-hidden="true">PDF</span>
              <span className="as-file-name" title={pdf.name}>
                {pdf.name}
                <small>{formatSize(pdf.size)} · the assistant will read it</small>
              </span>
              <button type="button" onClick={() => setPdf(null)} disabled={busy} aria-label="Remove the PDF" title="Remove">
                ✕
              </button>
            </div>
          )}

          {/* Input */}
          {mode === 'text' ? (
            <form className="as-input" onSubmit={submit}>
              {attachButton}
              <textarea
                ref={inputRef}
                value={input}
                rows={1}
                maxLength={2000}
                                placeholder={pdf ? 'Ask about the PDF, or press send...' : 'Ask anything, or say what to build...'}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    ask(input)
                  }
                }}
                aria-label="Message"
              />
              <button type="submit" disabled={busy || (!input.trim() && !pdf)} aria-label="Send">
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2Z" />
                </svg>
              </button>
            </form>
          ) : (
            <div className="as-voice">
              <div className="as-voice-row">
              {attachButton}
              <button
                type="button"
                className={`as-mic ${voiceState}`}
                onClick={voiceState === 'recording' ? stopRecording : voiceState === 'speaking' ? stopSpeaking : startRecording}
                disabled={voiceBusy || busy}
                aria-label={voiceState === 'recording' ? 'Stop and send' : voiceState === 'speaking' ? 'Stop speaking' : 'Start talking'}
              >
                {voiceState === 'recording' ? '■' : voiceState === 'speaking' ? '❚❚' : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <rect x="9" y="3" width="6" height="11" rx="3" />
                    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                  </svg>
                )}
              </button>
              {/* keeps the microphone centred */}
              <span className="as-attach-spacer" aria-hidden="true" />
              </div>
              <p className="as-voice-hint">
                {voiceState === 'recording'
                  ? `Listening... ${Math.floor(recordMs / 1000)}s · tap to send`
                  : voiceState === 'transcribing'
                    ? 'Understanding what you said...'
                    : voiceState === 'thinking'
                      ? 'Thinking...'
                      : voiceState === 'speaking'
                        ? 'Speaking... tap to stop'
                        : pdf
                          ? 'Tap the microphone and ask about your PDF'
                          : 'Tap the microphone and talk'}
              </p>
            </div>
          )}
        </section>
      )}

      {questionsFor !== null && (
        <QuestionsPanel
          siteId={questionsFor}
          onClose={() => setQuestionsFor(null)}
          onSubmitted={(id) => {
            setQuestionsFor(null)
            add({ role: 'assistant', text: 'Thanks! Your answers are saved and the website is being rebuilt with them.' })
            navigate(`/build/${id}`)
          }}
        />
      )}
      {logsFor !== null && <LogsPanel siteId={logsFor} onClose={() => setLogsFor(null)} />}
    </>
  )
}
