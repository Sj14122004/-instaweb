import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import LoadingScreen from '../components/LoadingScreen'
import SiteRender, { type Photo, type SiteContent } from '../components/SiteRender'
import './SiteView.css'

interface PublicData {
  business_name: string | null
  city: string | null
  content: SiteContent
  photos: Photo[]
}

/** A published website at /s/:slug. Open to everyone; no login, no app branding. */
export default function PublicSite() {
  const { slug } = useParams()
  const [site, setSite] = useState<PublicData | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch(`/api/public/sites/${encodeURIComponent(slug ?? '')}`, { headers: { Accept: 'application/json' } })
      .then(async (res) => {
        if (res.status === 404) throw new Error('This website is not published, or the link is wrong.')
        if (!res.ok) throw new Error('This website could not be loaded. Please try again later.')
        setSite((await res.json()).site)
      })
      .catch((e: Error) => setError(e.message))
  }, [slug])

  useEffect(() => {
    if (!site) return
    const c = site.content
    document.title = c.seo?.title || site.business_name || c.hero?.headline || 'Website'
    // Search-engine description for this business.
    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    if (!meta) {
      meta = document.createElement('meta')
      meta.name = 'description'
      document.head.appendChild(meta)
    }
    meta.content = c.seo?.description ?? ''
  }, [site])

  if (error) return <main className="sv-public-state">{error}</main>
  if (!site) return <LoadingScreen steps={['Loading the website', 'Almost ready']} label="Loading the website" />

  return (
    <div className="sv">
      <SiteRender content={site.content} businessName={site.business_name} city={site.city} photos={site.photos} />
    </div>
  )
}
