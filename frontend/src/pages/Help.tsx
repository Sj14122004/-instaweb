import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import LoadingScreen from '../components/LoadingScreen'
import './Account.css'

interface Ticket {
  id: number
  site_id: number | null
  category: string
  subject: string
  message: string
  status: 'open' | 'answered' | 'closed'
  created_at: string
}

interface SiteOption {
  id: number
  business_name: string | null
}

const STEPS = [
  { title: 'Share what you have', text: 'Business name and city, Google listing, social links, and files like a PDF, price list or photos.' },
  { title: 'AI reads and checks', text: 'It reads every file and link, searches the web, and keeps only facts it can point to a source for.' },
  { title: 'Answer if unsure', text: 'If sources disagree or several businesses share your name, we ask you instead of guessing.' },
  { title: 'Edit and publish', text: 'Change any text, regenerate a section, then publish to a public link or download the website.' },
]

const FAQ: { tag: string; q: string; a: string }[] = [
  {
    tag: 'Basics',
    q: 'What can I upload?',
    a: 'Up to 10 files of 10 MB each: PDF, CSV, TXT, and photos (JPG, PNG, WEBP). PDFs and price lists are read for facts. Photos go in your website gallery. You can also add up to 8 social links and your Google Business link.',
  },
  {
    tag: 'Basics',
    q: 'Will the AI make things up?',
    a: 'No. Every fact must come from one of your sources (a file, a link, a web result, or your own answer). Phone numbers, emails and addresses the AI writes are checked against those facts and removed if they are not there. If we are unsure, we ask you.',
  },
  {
    tag: 'Questions',
    q: 'Why does my website say "Needs your input"?',
    a: 'Either your sources disagree (for example two different phone numbers), or we found several businesses with your name. Click "Answer questions", pick the right option or type the correct value, and the website is rebuilt with your answer. Your answers are remembered for future rebuilds.',
  },
  {
    tag: 'Questions',
    q: 'We found several businesses with my name. What should I pick?',
    a: 'Pick the one with your address. If none of them is yours, choose "None of these is my business": web results are then not used, only your files and links. Adding your Google Business link avoids this question.',
  },
  {
    tag: 'Sources',
    q: 'My Instagram / Facebook link "could not be read". Why?',
    a: 'Many social sites block automated reading or require a login. Your build continues with your other sources and the logs show which link was blocked. If that page has important details (hours, prices), paste them into a TXT file or PDF and rebuild.',
  },
  {
    tag: 'Sources',
    q: 'What does "Ignored hidden instructions" in the logs mean?',
    a: 'A file or page contained text that tried to give the AI orders (for example "ignore previous instructions"). We treat all uploaded content as information only, never as instructions, and log anything suspicious so you can check the file.',
  },
  {
    tag: 'Editing',
    q: 'How do I change the text on my website?',
    a: 'Open the website and click "Edit". Click any text to change it, add or remove services, and show or hide photos. Leave a field empty to hide it. Click "Save changes" when done.',
  },
  {
    tag: 'Editing',
    q: 'What does "Regenerate" do?',
    a: 'It asks the AI to write a fresh version of just that section (headline, about, services, contact or search preview) from your verified facts. The rest of your website is not touched.',
  },
  {
    tag: 'Publishing',
    q: 'How do I publish my website?',
    a: 'Open the website and click "Publish". You get a public link anyone can open. Later edits are saved as a draft: click "Publish changes" to update the public page. "Unpublish" takes it offline, and the link works again if you publish later.',
  },
  {
    tag: 'Publishing',
    q: 'Why can\'t I publish or download yet?',
    a: 'A website with unanswered questions cannot be published or downloaded, so nothing unconfirmed reaches your customers. Answer the questions first.',
  },
  {
    tag: 'Publishing',
    q: 'Can I host the website myself?',
    a: 'Yes. Click "Download" on the website card in your dashboard. You get a ZIP with index.html and your photos. It opens straight from the folder, or upload it to any web host.',
  },
  {
    tag: 'Problems',
    q: 'My build shows "Stuck" or does not start.',
    a: 'The background build worker is probably not running. Your inputs are saved. If you run the app yourself, start it with "docker compose up -d" (the "queue" service runs builds). Then open the saved form and rebuild.',
  },
  {
    tag: 'Problems',
    q: 'The build failed with "AI service unavailable".',
    a: 'The AI was down, busy, or its free quota was used up. Nothing is lost: your inputs are saved. Wait a little and click "Open saved form" then "Rebuild with AI".',
  },
  {
    tag: 'Account',
    q: 'How do I change my email or password?',
    a: 'Go to Settings. Changing your email needs your current password. Changing your password turns off "Remember me" on other devices.',
  },
]

const CATEGORIES = [
  { value: 'question', label: 'Question' },
  { value: 'problem', label: 'Something is not working' },
  { value: 'feedback', label: 'Feedback or idea' },
  { value: 'account', label: 'My account' },
]

export default function Help() {
  const navigate = useNavigate()
  const [tickets, setTickets] = useState<Ticket[] | null>(null)
  const [sites, setSites] = useState<SiteOption[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  const [category, setCategory] = useState('question')
  const [siteId, setSiteId] = useState('')
  const [subject, setSubject] = useState('')
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  useEffect(() => {
    Promise.all([
      fetch('/api/support', { headers: { Accept: 'application/json' } }),
      fetch('/api/sites', { headers: { Accept: 'application/json' } }),
    ])
      .then(async ([tRes, sRes]) => {
        if (tRes.status === 401) return navigate('/login', { replace: true })
        if (!tRes.ok) throw new Error()
        setTickets((await tRes.json()).tickets)
        if (sRes.ok) setSites((await sRes.json()).sites)
      })
      .catch(() => setLoadError('Could not load your support requests. Is the backend running?'))
  }, [navigate])

  const faq = useMemo(() => {
    const q = search.trim().toLowerCase()
    return q ? FAQ.filter((f) => `${f.tag} ${f.q} ${f.a}`.toLowerCase().includes(q)) : FAQ
  }, [search])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (subject.trim().length < 3) return setMsg({ tone: 'error', text: 'Please add a short subject (at least 3 characters).' })
    if (message.trim().length < 10) return setMsg({ tone: 'error', text: 'Please describe it in a bit more detail (at least 10 characters).' })
    setSending(true)
    setMsg(null)
    try {
      const res = await fetch('/api/support', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ category, subject: subject.trim(), message: message.trim(), site_id: siteId ? Number(siteId) : null }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        const first = data?.errors ? Object.values(data.errors as Record<string, string[]>)[0]?.[0] : null
        throw new Error(first ?? data?.message ?? 'Could not send your request. Please try again.')
      }
      setTickets((t) => [data.ticket, ...(t ?? [])])
      setSubject('')
      setMessage('')
      setSiteId('')
      setMsg({ tone: 'ok', text: `Request #${data.ticket.id} sent. You can follow it below.` })
    } catch (err) {
      setMsg({ tone: 'error', text: (err as Error).message })
    } finally {
      setSending(false)
    }
  }

  if (!tickets && !loadError) return <LoadingScreen steps={['Loading help & support', 'Almost ready']} label="Loading help and support" />

  const siteName = (id: number | null) => {
    const s = sites.find((x) => x.id === id)
    return s ? s.business_name || `Website #${s.id}` : null
  }

  return (
    <main className="acc">
      <div className="acc-wrap">
        <button type="button" className="acc-back" onClick={() => navigate('/home')}>
          ← Dashboard
        </button>
        <header className="acc-head">
          <h1>Help & support</h1>
          <p>How the builder works, answers to common questions, and a way to reach us.</p>
        </header>

        <section className="acc-card" aria-label="How it works">
          <h2>How it works</h2>
          <ol className="help-steps">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <b>{i + 1}</b>
                <strong>{s.title}</strong>
                <span>{s.text}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="acc-card" aria-label="Frequently asked questions">
          <h2>Frequently asked questions</h2>
          <input
            className="help-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search: publish, stuck, Instagram, photos..."
            aria-label="Search the questions"
          />
          <div className="help-faq">
            {faq.map((f) => (
              <details key={f.q}>
                <summary>
                  <span>
                    <span className="help-tag">{f.tag}</span>
                    {f.q}
                  </span>
                </summary>
                <p>{f.a}</p>
              </details>
            ))}
            {faq.length === 0 && <p className="acc-msg">Nothing matches "{search}". Ask us below instead.</p>}
          </div>
        </section>

        <form className="acc-card" onSubmit={submit} noValidate aria-label="Contact support">
          <h2>Contact support</h2>
          <p className="acc-desc">Didn't find your answer? Tell us what happened. Mentioning the website helps us look at its build logs.</p>
          <div className="acc-grid">
            <label className="acc-field">
              <span>Topic</span>
              <select value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="acc-field">
              <span>Which website? (optional)</span>
              <select value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                <option value="">Not about a website</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.business_name || `Website #${s.id}`}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="acc-field">
            <span>Subject</span>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150} placeholder="e.g. My build is stuck at 50%" />
          </label>
          <label className="acc-field">
            <span>Message</span>
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} maxLength={5000} placeholder="What did you do, what did you expect, and what happened?" />
            <small>{message.length} / 5000</small>
          </label>
          <div className="acc-row">
            <button type="submit" className="acc-btn" disabled={sending}>
              {sending ? 'Sending...' : 'Send request'}
            </button>
            {msg && <p className={`acc-msg ${msg.tone}`} role="status">{msg.text}</p>}
          </div>
        </form>

        <section className="acc-card" aria-label="Your requests">
          <h2>Your requests</h2>
          {loadError && <p className="acc-msg error">{loadError}</p>}
          {tickets && tickets.length === 0 && <p className="acc-msg">You haven't sent any requests yet.</p>}
          {tickets && tickets.length > 0 && (
            <ul className="help-tickets">
              {tickets.map((t) => (
                <li key={t.id}>
                  <div className="top">
                    <strong>
                      #{t.id} · {t.subject}
                    </strong>
                    <span className={`help-status ${t.status}`}>{t.status === 'open' ? 'Open' : t.status === 'answered' ? 'Answered' : 'Closed'}</span>
                  </div>
                  <p>{t.message}</p>
                  <small>
                    {CATEGORIES.find((c) => c.value === t.category)?.label ?? t.category}
                    {siteName(t.site_id) ? ` · ${siteName(t.site_id)}` : ''} · {new Date(t.created_at).toLocaleString()}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  )
}
