import type { ReactNode } from 'react'

/** The website the AI wrote (see SiteWriter::normalize on the backend for the shape). */
export interface SiteContent {
  hero?: { headline?: string | null; subheadline?: string | null }
  about?: { text?: string | null }
  services?: { name?: string | null; price?: string | number | null; description?: string | null }[]
  contact?: { phone?: string | null; email?: string | null; address?: string | null; opening_hours?: string | null }
  seo?: { title?: string | null; description?: string | null }
  photos?: number[] // ids of the uploaded photos the gallery shows
}

export interface Photo {
  id: number
  name: string
  url: string
}

export type SectionKey = 'hero' | 'about' | 'services' | 'contact' | 'seo'

interface Props {
  content: SiteContent
  businessName: string | null
  city: string | null
  photos: Photo[] // every photo the gallery may show
  /** Editing: change the draft in place. */
  onChange?: (next: SiteContent) => void
  /** Owner tools shown in each section's header (e.g. a Regenerate button). */
  tools?: (section: SectionKey) => ReactNode
}

const CONTACT_FIELDS = [
  { key: 'phone', label: 'Phone' },
  { key: 'email', label: 'Email' },
  { key: 'address', label: 'Address' },
  { key: 'opening_hours', label: 'Opening hours' },
] as const

/** An input that looks like the text it edits. */
function Field({
  value,
  onChange,
  placeholder,
  multiline,
  className = '',
  label,
}: {
  value: string | number | null | undefined
  onChange: (v: string) => void
  placeholder: string
  multiline?: boolean
  className?: string
  label: string
}) {
  const v = value == null ? '' : String(value)
  return multiline ? (
    <textarea
      className={`sv-edit ${className}`}
      value={v}
      placeholder={placeholder}
      aria-label={label}
      rows={Math.max(2, Math.ceil(v.length / 70) + v.split('\n').length - 1)}
      onChange={(e) => onChange(e.target.value)}
    />
  ) : (
    <input className={`sv-edit ${className}`} value={v} placeholder={placeholder} aria-label={label} onChange={(e) => onChange(e.target.value)} />
  )
}

/** The business website: the same layout for the owner's preview, the editor and the public page. */
export default function SiteRender({ content: c, businessName, city, photos, onChange, tools }: Props) {
  const editing = !!onChange
  const name = businessName || c.hero?.headline || 'Website'

  const set = <K extends keyof SiteContent>(key: K, value: SiteContent[K]) => onChange?.({ ...c, [key]: value })
  const services = editing ? c.services ?? [] : (c.services ?? []).filter((s) => s.name)
  const contact = c.contact ?? {}
  const shownIds = c.photos ?? photos.map((p) => p.id)
  const gallery = editing ? photos : photos.filter((p) => shownIds.includes(p.id))

  const contactRows = CONTACT_FIELDS.map((f) => ({
    ...f,
    value: contact[f.key],
    href:
      f.key === 'phone' && contact.phone
        ? `tel:${contact.phone.replace(/[^\d+]/g, '')}`
        : f.key === 'email' && contact.email
          ? `mailto:${contact.email}`
          : null,
  })).filter((r) => editing || r.value)

  const head = (title: string, section?: SectionKey) => (
    <div className="sv-section-head">
      <h2>{title}</h2>
      {section && tools?.(section)}
    </div>
  )

  return (
    <>
      <header className="sv-nav">
        <span className="sv-brand">{name}</span>
        <nav>
          {(editing || c.about?.text) && <a href="#about">About</a>}
          {services.length > 0 && <a href="#services">Services</a>}
          {gallery.length > 0 && <a href="#gallery">Gallery</a>}
          {contactRows.length > 0 && <a href="#contact">Contact</a>}
        </nav>
      </header>

      <section className="sv-hero">
        {tools && <div className="sv-hero-tools">{tools('hero')}</div>}
        {editing ? (
          <>
            <Field
              className="sv-edit-h1"
              label="Headline"
              value={c.hero?.headline}
              placeholder={name}
              onChange={(v) => set('hero', { ...c.hero, headline: v })}
            />
            <Field
              className="sv-edit-sub"
              label="Subheadline"
              multiline
              value={c.hero?.subheadline}
              placeholder="A short line under the headline (optional)"
              onChange={(v) => set('hero', { ...c.hero, subheadline: v })}
            />
          </>
        ) : (
          <>
            <h1>{c.hero?.headline || name}</h1>
            {c.hero?.subheadline && <p>{c.hero.subheadline}</p>}
          </>
        )}
        {city && <span className="sv-city">{city}</span>}
      </section>

      {(editing || c.about?.text) && (
        <section id="about" className="sv-section">
          {head('About us', 'about')}
          {editing ? (
            <Field
              className="sv-about"
              label="About text"
              multiline
              value={c.about?.text}
              placeholder="Tell visitors about the business (leave empty to hide this section)"
              onChange={(v) => set('about', { text: v })}
            />
          ) : (
            <p className="sv-about">{c.about?.text}</p>
          )}
        </section>
      )}

      {(editing || services.length > 0) && (
        <section id="services" className="sv-section">
          {head('Our services', 'services')}
          <div className="sv-services">
            {services.map((s, i) =>
              editing ? (
                <article key={i} className="sv-service editing">
                  <div className="sv-service-top">
                    <Field
                      label={`Service ${i + 1} name`}
                      value={s.name}
                      placeholder="Service or product"
                      onChange={(v) => set('services', services.map((x, j) => (j === i ? { ...x, name: v } : x)))}
                    />
                    <Field
                      className="sv-price"
                      label={`Service ${i + 1} price`}
                      value={s.price}
                      placeholder="Price"
                      onChange={(v) => set('services', services.map((x, j) => (j === i ? { ...x, price: v } : x)))}
                    />
                  </div>
                  <Field
                    label={`Service ${i + 1} description`}
                    multiline
                    value={s.description}
                    placeholder="Description (optional)"
                    onChange={(v) => set('services', services.map((x, j) => (j === i ? { ...x, description: v } : x)))}
                  />
                  <button
                    type="button"
                    className="sv-remove"
                    onClick={() => set('services', services.filter((_, j) => j !== i))}
                  >
                    Remove
                  </button>
                </article>
              ) : (
                <article key={i} className="sv-service">
                  <div className="sv-service-top">
                    <h3>{s.name}</h3>
                    {s.price != null && s.price !== '' && <span className="sv-price">{s.price}</span>}
                  </div>
                  {s.description && <p>{s.description}</p>}
                </article>
              ),
            )}
            {editing && (
              <button
                type="button"
                className="sv-add"
                onClick={() => set('services', [...services, { name: '', price: null, description: null }])}
              >
                + Add a service
              </button>
            )}
          </div>
        </section>
      )}

      {gallery.length > 0 && (
        <section id="gallery" className="sv-section">
          {head('Gallery')}
          {editing && <p className="sv-hint">Click a photo to show or hide it on your website.</p>}
          <div className="sv-gallery">
            {gallery.map((p) => {
              const shown = shownIds.includes(p.id)
              return editing ? (
                <button
                  key={p.id}
                  type="button"
                  className={`sv-photo toggle ${shown ? '' : 'hidden'}`}
                  aria-pressed={shown}
                  onClick={() => set('photos', shown ? shownIds.filter((id) => id !== p.id) : [...shownIds, p.id])}
                >
                  <img src={p.url} alt={p.name} loading="lazy" />
                  <span>{shown ? 'Shown' : 'Hidden'}</span>
                </button>
              ) : (
                <a key={p.id} className="sv-photo" href={p.url} target="_blank" rel="noreferrer">
                  <img src={p.url} alt={`${name} photo`} loading="lazy" />
                </a>
              )
            })}
          </div>
        </section>
      )}

      {contactRows.length > 0 && (
        <section id="contact" className="sv-section">
          {head('Contact', 'contact')}
          <dl className="sv-contact">
            {contactRows.map((r) => (
              <div key={r.key}>
                <dt>{r.label}</dt>
                <dd>
                  {editing ? (
                    <Field
                      label={r.label}
                      multiline={r.key === 'address' || r.key === 'opening_hours'}
                      value={r.value}
                      placeholder="Leave empty to hide"
                      onChange={(v) => set('contact', { ...contact, [r.key]: v })}
                    />
                  ) : r.href ? (
                    <a href={r.href}>{r.value}</a>
                  ) : (
                    r.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <footer className="sv-footer">
        © {new Date().getFullYear()} {name}
      </footer>
    </>
  )
}
