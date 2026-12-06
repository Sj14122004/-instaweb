import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Background3D, NeuralSphere } from './components/Scene3D'
import './App.css'

const steps = [
  'Reading your price list...',
  'Checking your Google Business listing...',
  'Cross-checking phone numbers...',
  'Verifying every fact against a source...',
  'Designing your website...',
]

/** Types out each step, pauses, then moves to the next. */
function useTyping(lines: string[]) {
  const [text, setText] = useState('')
  useEffect(() => {
    let line = 0, char = 0, deleting = false
    const id = setInterval(() => {
      const full = lines[line]
      if (!deleting) {
        char++
        if (char > full.length + 25) deleting = true // hold the full line briefly
      } else {
        char -= 2
        if (char <= 0) {
          deleting = false
          char = 0
          line = (line + 1) % lines.length
        }
      }
      setText(full.slice(0, Math.max(0, Math.min(char, full.length))))
    }, 45)
    return () => clearInterval(id)
  }, [lines])
  return text
}

function App() {
  const typed = useTyping(steps)
  const navigate = useNavigate()

  // Session or "Remember me" cookie still valid? Go straight to /home.
  // Show only the background until we know, so the landing page doesn't flash.
  const [checking, setChecking] = useState(true)
  useEffect(() => {
    fetch('/api/me', { headers: { Accept: 'application/json' } })
      .then((res) => {
        if (res.ok) navigate('/home', { replace: true })
        else setChecking(false)
      })
      .catch(() => setChecking(false))
  }, [navigate])

  return (
    <main className="ai-page">
      <Background3D />
      <NeuralSphere />

      {/* While checking login, show only the 3D animation; the text appears after. */}
      {!checking && (
      <div className="content">
        <span className="badge">
          AI-powered website builder
        </span>

        <h1 className="title">
          AI Builds <span className="gradient">My Website</span>
        </h1>

        <p className="subtitle">
          Share your business name, links and files. Our AI reads them, checks the facts, and builds a site
          you can publish in minutes. It never invents details.
        </p>

        <div className="terminal">
          <span className="prompt">&gt;</span> {typed}
          <span className="caret" />
        </div>

        <button type="button" className="cta" onClick={() => navigate('/login')}>
          Build my website
        </button>
      </div>
      )}
    </main>
  )
}

export default App
