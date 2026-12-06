import type { CSSProperties, ReactNode } from 'react'
import './Footer.css'

// TODO: replace these placeholder links with your real profiles.
const SOCIAL_LINKS: { name: string; href: string; color: string; icon: ReactNode }[] = [
  {
    name: 'LinkedIn',
    href: '#',
    color: '#0a66c2',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor">
        <circle cx="5" cy="5" r="2.2" />
        <rect x="3" y="9" width="4" height="12" rx="0.5" />
        <path d="M10 9h3.8v1.8c.6-1.1 2-2.1 4-2.1 3.4 0 4.2 2.2 4.2 5.1V21h-4v-6.3c0-1.5-.4-2.6-1.8-2.6-1.5 0-2.2 1.1-2.2 2.6V21h-4Z" />
      </svg>
    ),
  },
  {
    name: 'Instagram',
    href: '#',
    color: '#e1306c',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    name: 'Gmail',
    href: 'mailto:hello@example.com',
    color: '#ea4335',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="M3.5 6.5 12 13l8.5-6.5" />
      </svg>
    ),
  },
  {
    name: 'Facebook',
    href: '#',
    color: '#1877f2',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M13.5 22v-8h2.7l.4-3.2h-3.1V8.8c0-.9.3-1.6 1.6-1.6h1.7V4.4c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.3H7.5V14h2.7v8Z" />
      </svg>
    ),
  },
  {
    name: 'X',
    href: '#',
    color: '#e5e7eb',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M4 3.5h4.6l11.4 17H15.4Z" />
        <path d="M18.6 3.5h1.9l-6.9 7.9-1-1.4Z M5.4 20.5H3.5l7-8 1 1.4Z" />
      </svg>
    ),
  },
  {
    name: 'YouTube',
    href: '#',
    color: '#ff0000',
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.6 2.6 0 0 0 2.4 7.2 27 27 0 0 0 2 12a27 27 0 0 0 .4 4.8 2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8A27 27 0 0 0 22 12a27 27 0 0 0-.4-4.8ZM10 15V9l5.2 3Z" />
      </svg>
    ),
  },
  {
    name: 'WhatsApp',
    href: '#',
    color: '#25d366',
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
        <path d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.5-1.2A9 9 0 1 0 12 3Z" />
        <path
          d="M8.8 8.2c.2-.4.5-.4.8-.4h.5c.2 0 .4.1.5.4l.7 1.6c.1.2 0 .5-.1.6l-.5.6c-.1.2-.1.4 0 .6.7 1.2 1.6 2.1 2.8 2.7.2.1.4.1.6-.1l.6-.7c.2-.2.4-.2.6-.1l1.6.8c.2.1.4.3.3.6 0 .9-.7 1.6-1.6 1.7-1.1.1-2.5-.3-4.2-1.7-1.7-1.5-2.6-3-2.8-4.2-.1-.8.1-1.4.2-1.4Z"
          fill="currentColor"
          stroke="none"
        />
      </svg>
    ),
  },
]

export default function Footer() {
  return (
    <footer className="footer">
      <span className="footer-copy">© {new Date().getFullYear()} InstaWeb</span>

      <ul className="footer-social">
        {SOCIAL_LINKS.map((s) => (
          <li key={s.name}>
            <a
              href={s.href}
              target={s.href.startsWith('http') ? '_blank' : undefined}
              rel="noreferrer"
              aria-label={s.name}
              title={s.name}
              className="social-btn"
              style={{ '--brand': s.color } as CSSProperties}
            >
              {s.icon}
            </a>
          </li>
        ))}
      </ul>
    </footer>
  )
}
